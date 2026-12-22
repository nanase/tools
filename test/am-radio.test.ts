import { describe, expect, it } from 'vitest';
import { NULL_FLOOR, pattern } from '../src/tools/am-radio/antenna';
import { estimate } from '../src/tools/am-radio/estimate';
import { groundWave, groundWaveMixed } from '../src/tools/am-radio/ground-wave';
import { ATM, atmNoise, budget, manMade, WALLS } from '../src/tools/am-radio/noise';
import {
  cloneSetup,
  derive,
  groundOf,
  makeCoast,
  SETUP_DEFAULTS,
  STORM_REF,
  stormDbuv,
} from '../src/tools/am-radio/setup';
import { hourlyLoss, skyWave } from '../src/tools/am-radio/sky-wave';

/* AM ラジオの伝搬・雑音・アンテナの式。src/tools/am-radio/ground-wave.ts・sky-wave.ts・noise.ts・antenna.ts */

const db = (x: number) => 20 * Math.log10(x);
const gw = (fkHz: number, dKm: number, ground: Parameters<typeof groundWave>[2]) =>
  groundWave(fkHz, dKm, ground, { pkW: 1 });

describe('地上波', () => {
  it('ITU-R P.368 の曲線（図を読み取った値）と 2 dB 以内で合う', () => {
    const points: [string, number, number, Parameters<typeof groundWave>[2], number][] = [
      ['海・1 MHz・109 km（P.368-10 の図 2）', 1000, 109, 'sea', 68.8],
      ['陸・1 MHz・134 km（P.368-9 の図 6）', 1000, 134, 'land', 33.4],
      ['乾いた陸・1 MHz・92 km（P.368-9 の図 8）', 1000, 92, 'dry', 24.1],
      ['εr 3・σ 1e−5・30 kHz・100 km（P.368-10 の図 4）', 30, 100, { sigma: 1e-5, eps: 3 }, 53],
      ['εr 3・σ 1e−4・30 kHz・259 km', 30, 259, { sigma: 1e-4, eps: 3 }, 55.6],
    ];
    for (const [name, f, d, g, want] of points) expect(Math.abs(gw(f, d, g) - want), name).toBeLessThan(2);
  });

  it('1 kW・1 MHz の表が試作の値と同じ', () => {
    const table: [Parameters<typeof groundWave>[2], number[]][] = [
      ['sea', [89.5, 79.82, 68.52, 54.9]],
      ['land', [80.46, 61.56, 37.89, 11.25]],
      ['dry', [63.31, 43.7, 21.16, -5.8]],
      ['wet', [86.51, 72.47, 50.51, 23.51]],
    ];
    for (const [g, row] of table)
      [10, 30, 100, 300].forEach((d, i) => {
        expect(gw(1000, d, g), `${g} ${d} km`).toBeCloseTo(row[i], 1);
      });
  });

  it('平面大地の式と剰余級数のつなぎ目（80 km の辺り）に段がない', () => {
    expect(gw(1000, 79, 'land')).toBeCloseTo(42.6, 1);
    expect(gw(1000, 81, 'land')).toBeCloseTo(42.2, 1);
    let prev = gw(1000, 60, 'land');
    for (let d = 60.25; d <= 100; d += 0.25) {
      const e = gw(1000, d, 'land');
      expect(Math.abs(e - prev), `${d} km`).toBeLessThan(0.1);
      expect(e).toBeLessThan(prev);
      prev = e;
    }
  });

  it('海と陸の混合路（Millington）は、陸だけと海だけの間に入り、向きを入れ替えても同じ', () => {
    const mixed = groundWaveMixed(
      1000,
      [
        { km: 10, ground: 'land' },
        { km: 280, ground: 'sea' },
        { km: 10, ground: 'land' },
      ],
      { pkW: 1 },
    );
    expect(mixed).toBeCloseTo(45.35, 1);
    expect(mixed).toBeGreaterThan(gw(1000, 300, 'land') + 20);
    expect(mixed).toBeLessThan(gw(1000, 300, 'sea'));
    const a = groundWaveMixed(
        1000,
        [
          { km: 100, ground: 'sea' },
          { km: 50, ground: 'land' },
        ],
        { pkW: 1 },
      ),
      b = groundWaveMixed(
        1000,
        [
          { km: 50, ground: 'land' },
          { km: 100, ground: 'sea' },
        ],
        { pkW: 1 },
      );
    expect(a).toBeCloseTo(b, 9);
    expect(groundWaveMixed(1000, [{ km: 100, ground: 'land' }], { pkW: 1 })).toBeCloseTo(gw(1000, 100, 'land'), 9);
  });
});

describe('空間波', () => {
  it('夜の空間波が P.1147 の式の値（100 kW・1 MHz）と同じ', () => {
    const want: [number, number, number][] = [
      [100, 69.6, 56.4],
      [300, 69.8, 51.3],
      [500, 66.3, 46.8],
      [1000, 59.1, 39.2],
      [1500, 54.1, 34.1],
      [2000, 50.2, 30.2],
    ];
    for (const [d, E, E0] of want) {
      const s = skyWave(1000, d, { pkW: 100 });
      expect(s.E, `${d} km`).toBeCloseTo(E, 0);
      expect(s.E0, `${d} km`).toBeCloseTo(E0, 0);
      expect(s.k).toBeCloseTo(7.54, 2);
    }
    /* P.1147 の図 4b の Φ = 30° の曲線は 1000 km で約 39 */
    expect(Math.abs(skyWave(1000, 1000, { pkW: 100 }).E0 - 39)).toBeLessThan(1);
  });

  it('昼は D 層の吸収（時刻の損失 Lt）で 43 dB 弱まり、夏は朝夕も吸収が残る', () => {
    const hours = [0, 6, 8, 12, 16, 18, 20, 22],
      jan = [0, 2.2, 28.3, 43, 25.2, 5.9, 1.7, 0],
      jul = [0, 29, 36.4, 43, 33.9, 25.4, 6.2, 1.8];
    hours.forEach((h, i) => {
      expect(hourlyLoss(h, { month: 1 }).L, `1 月 ${h} 時`).toBeCloseTo(jan[i], 0);
      expect(hourlyLoss(h, { month: 7 }).L, `7 月 ${h} 時`).toBeCloseTo(jul[i], 0);
    });
    const day = skyWave(1000, 500, { pkW: 100, jst: 12, month: 1 }).E,
      night = skyWave(1000, 500, { pkW: 100, jst: 22, month: 1 }).E;
    expect(night - day).toBeCloseTo(43, 0);
  });

  it('日の出は冬に遅く夏に早い（日本の中ほど、地方平均時）', () => {
    const w = hourlyLoss(12, { month: 1 }),
      s = hourlyLoss(12, { month: 7 });
    expect(w.sunrise).toBeCloseTo(7.13, 1);
    expect(w.sunset).toBeCloseTo(17.18, 1);
    expect(s.sunrise).toBeCloseTo(4.95, 1);
    expect(s.sunset).toBeCloseTo(19.24, 1);
  });
});

describe('雑音', () => {
  it('大気雑音は P.372 の読み取りの表（1 MHz、4 時間ごと）を返し、間は直線でつなぐ', () => {
    const seasons: [number, keyof typeof ATM][] = [
      [1, 'winter'],
      [4, 'spring'],
      [7, 'summer'],
      [10, 'autumn'],
    ];
    for (const [m, key] of seasons)
      [2, 6, 10, 14, 18, 22].forEach((h, i) => {
        expect(atmNoise(1000, h, m), `${key} ${h} 時`).toBe(ATM[key][i]);
      });
    expect(atmNoise(1000, 12, 1)).toBeCloseTo((34 + 37) / 2, 9);
    /* 夜の大気雑音は周波数が低いほど強い */
    expect(atmNoise(531, 22, 7)).toBeGreaterThan(atmNoise(1000, 22, 7));
    expect(atmNoise(1000, 22, 7)).toBeGreaterThan(atmNoise(1602, 22, 7));
  });

  it('人工雑音は都市ほど強い', () => {
    expect([manMade('city', 1000), manMade('resid', 1000), manMade('rural', 1000), manMade('quiet', 1000)]).toEqual([
      76.8, 72.5, 67.2, 53.6,
    ]);
  });

  it('budget は昼の住宅地で人工雑音、夏の夜の静かな田園で大気雑音が勝つ', () => {
    const day = budget(60, { fkHz: 1000, jst: 12, month: 1, area: 'resid', ant: 'bar' }),
      night = budget(60, { fkHz: 1000, jst: 22, month: 7, area: 'quiet', ant: 'wire' });
    expect(day.faAtm).toBe(35.5);
    expect(day.faMan).toBe(72.5);
    expect(day.cnr).toBeCloseTo(43.46, 2);
    expect(day.rxcnr).toBeCloseTo(35.96, 2);
    expect(night.faAtm).toBe(77);
    expect(night.cnr).toBeCloseTo(38.94, 2);
    expect(night.rxcnr).toBeCloseTo(55.96, 2);
  });
});

describe('建物とアンテナ', () => {
  it('建物の弱まりの値', () => {
    expect(Object.values(WALLS).map((w) => w.db)).toEqual([0, 5, 15, 28]);
  });

  it('バーアンテナは 8 の字で、谷は −25 dB で止まる', () => {
    const bar = { kind: 'bar', deg: 0 };
    expect(db(pattern(bar, 90))).toBeCloseTo(0, 9);
    expect(db(pattern(bar, 270))).toBeCloseTo(0, 9);
    expect(db(pattern(bar, 30))).toBeCloseTo(-6.02, 2);
    expect(db(pattern(bar, 10))).toBeCloseTo(-15.21, 2);
    expect(pattern(bar, 0)).toBe(NULL_FLOOR);
    expect(pattern(bar, 180)).toBe(NULL_FLOOR);
    expect(db(NULL_FLOOR)).toBeCloseTo(-25, 9);
    expect(pattern({ kind: 'rod', deg: 0 }, 0)).toBe(1);
    expect(pattern(null, 0)).toBe(1);
  });

  it('見積もりでは、建物の弱まりの分だけ外の雑音との比は変わらず、受信機の雑音との比が落ちる', () => {
    const out = estimate({ cnr: 40, rxcnr: 80 }),
      inside = estimate({ cnr: 40, rxcnr: 50, wall: 28 });
    expect(out.carrier).toBeCloseTo(0, 6);
    expect(inside.carrier).toBeCloseTo(-28, 6);
    expect(inside.cn).toBeLessThan(out.cn - 15);
  });
});

describe('雷の空電の強さ', () => {
  const at = (pl: number) => {
    const st = cloneSetup(SETUP_DEFAULTS);
    st.storm = true;
    st.pl = pl;
    return stormDbuv(derive(st));
  };

  it('陸の 160 km で基準の 67 dBµV/m になる', () => {
    expect(STORM_REF).toEqual({ km: 160, dBuV: 67 });
    expect(at(SETUP_DEFAULTS.stormP - 160)).toBeCloseTo(67, 9);
  });

  it('雷雲から離れるほど弱く、20 km より近くは 20 km の値で止まる', () => {
    const p = SETUP_DEFAULTS.stormP;
    expect(at(p - 300)).toBeLessThan(at(p - 160));
    expect(at(p - 160)).toBeLessThan(at(p - 60));
    expect(at(p - 60)).toBeLessThan(at(p - 20));
    for (const dp of [-20, -10, 0, 5, 10, 20]) expect(at(p + dp), `${dp} km`).toBeCloseTo(at(p - 20), 9);
    expect(at(p + 40)).toBeLessThan(at(p + 20));
  });

  it('間が海と陸に分かれても 20 km の下限が効き、区間は同じ比で 20 km に延ばす', () => {
    /* 「海を越える」で A 局 250 km・人 270 km にすると、雷雲（260 km）から人までは海 5 km と陸 5 km */
    const st = cloneSetup(SETUP_DEFAULTS);
    Object.assign(st, { storm: true, ground: 'cross', pa: 250, pl: 270 });
    st.coast = makeCoast(st);
    derive(st);
    expect(groundOf(st, st.stormP, st.pl)).toEqual([
      { km: 5, ground: 'sea' },
      { km: 5, ground: 'land' },
    ]);
    const want =
      STORM_REF.dBuV +
      groundWaveMixed(st.f, [
        { km: 10, ground: 'sea' },
        { km: 10, ground: 'land' },
      ]) -
      groundWave(st.f, STORM_REF.km, 'land');
    expect(stormDbuv(st)).toBeCloseTo(want, 9);
    expect(stormDbuv(st)).toBeCloseTo(116.07, 1);
  });
});
