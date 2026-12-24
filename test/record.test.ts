/** レコードのページの計算: 録音と再生の補正、溝の形、針が読む音、針先の形、盤と針の動き、拡大の度合い */
import { describe, expect, it } from 'vitest';
import { Arm, REST, START } from '../src/tools/record/arm';
import { Camera, distOf, FADE, STOPS, settle, stopAt, uOf, zoomText } from '../src/tools/record/camera';
import { type Cut, cutSong, cutTone, DEEPEST, LEAD } from '../src/tools/record/cut';
import { FS, R_IN, R_OUT, radiusAt, SIDE, speedAt, timeAt } from '../src/tools/record/disc';
import { Groove, type Shape, type Wall } from '../src/tools/record/groove';
import { RPMS, SOURCE_ITEMS, SOURCES, TIP_ITEMS } from '../src/tools/record/menus';
import { TIPS, type TipId } from '../src/tools/record/params';
import { pitchText, timeText } from '../src/tools/record/readout';
import { gainAt, riaa } from '../src/tools/record/riaa';
import { SlowView } from '../src/tools/record/slow-view';
import { gapOf, heard } from '../src/tools/record/waves';
import { Pickup, sway } from '../src/tools/record/worklet';

const db = (x: number): number => 20 * Math.log10(x);
const WALLS: readonly Wall[] = [0, 1];
const grooveOf = (cut: Cut, s: Partial<Shape> = {}): Groove => {
  const g = new Groove();
  g.cut = cut;
  Object.assign(g.s, s);
  return g;
};
/** 針が読んだ音と刻んだ音の、半径 r [mm] でのずれ */
const gapAt = (g: Groove, r: number): number => {
  const t = Math.max(0.05, timeAt(r));
  return gapOf(
    WALLS.map((k) => heard(g, k, t, 600, true)),
    WALLS.map((k) => heard(g, k, t, 600)),
  );
};
const rms = (a: Float32Array): number => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

describe('録音と再生の補正', () => {
  /** 規格の時定数から求めた、再生の倍率 */
  const ideal = (f: number): number => {
    const w = 2 * Math.PI * f;
    return Math.hypot(1, w * 318e-6) / (Math.hypot(1, w * 3180e-6) * Math.hypot(1, w * 75e-6));
  };
  it.each([20, 50, 100, 500, 1000, 2122, 5000, 10000, 15000, 20000])('%d Hz で規格との差が 1 dB に収まる', (f) => {
    expect(Math.abs(db(gainAt(riaa(true), f)) - db(ideal(f) / ideal(1000)))).toBeLessThan(1);
  });
  it('録音と再生の補正を続けて掛けると、元の大きさに戻る', () => {
    for (const f of [20, 300, 1000, 8000, 20000])
      expect(gainAt(riaa(true), f) * gainAt(riaa(false), f)).toBeCloseTo(1, 6);
  });
});

describe('盤の寸法', () => {
  it('溝の時刻と半径を相互に変換でき、片面の終わりで最も内側に着く', () => {
    expect(radiusAt(0)).toBe(R_OUT);
    expect(radiusAt(SIDE)).toBeCloseTo(R_IN, 9);
    expect(radiusAt(timeAt(100))).toBeCloseTo(100, 9);
  });
  it('33 1/3 回転で、溝の速さは外側で約 0.51 m/s、内側で約 0.21 m/s になる', () => {
    expect(speedAt(R_OUT) / 1e6).toBeCloseTo(0.51, 2);
    expect(speedAt(R_IN) / 1e6).toBeCloseTo(0.21, 2);
  });
});

describe('溝に刻む', () => {
  const n = FS * 2,
    wave = (f: number, a = 0.8): Float32Array =>
      Float32Array.from({ length: n }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / FS));
  it('低い音・高い音・左右が逆の音でも、溝に収まる大きさになる', () => {
    for (const [L, R] of [
      [wave(40), wave(40)],
      [wave(12000), wave(12000)],
      [wave(400), wave(400, -0.8)],
    ]) {
      const { max, L: l, unit } = cutSong(L, R);
      expect(max.sum).toBeLessThanOrEqual(38.001);
      expect(max.diff).toBeLessThanOrEqual(DEEPEST + 1e-3);
      let steep = 0;
      for (let i = 1; i < l.length; i++) steep = Math.max(steep, Math.abs(l[i] - l[i - 1]) * unit * FS);
      /* 16 ビットに丸めるぶんだけ、上限をわずかに超える */
      expect(steep).toBeLessThan(speedAt(100) * 1.02);
    }
  });
  it('初めと終わりに音のない溝を足す', () => {
    const c = cutSong(wave(1000), wave(1000));
    expect(c.L.length).toBe(n + 2 * LEAD * FS);
    expect(Math.max(...c.L.subarray(0, FS).map(Math.abs))).toBeLessThan(60);
  });
  it('左右が同じ音なら深さは変わらず、逆の音にすると変わる', () => {
    const g = grooveOf(cutTone(1000));
    const deep = (): number => {
      let m = 0;
      for (let i = 0; i < 200; i++) m = Math.max(m, Math.abs(g.height(0, i / FS) + g.height(1, i / FS)));
      return m;
    };
    expect(deep()).toBeLessThan(0.01);
    g.s.sides = [1, -1];
    expect(deep()).toBeGreaterThan(5);
  });
  it('無音の曲も刻める', () => {
    const c = cutSong(new Float32Array(FS), new Float32Array(FS));
    expect(c.L.every((v) => v === 0)).toBe(true);
    expect(Number.isFinite(c.unit) && Number.isFinite(c.amp)).toBe(true);
  });
});

describe('針が読む音', () => {
  it('1 kHz を外側で読むと、刻んだ音とほとんど変わらない', () => {
    expect(gapAt(grooveOf(cutTone(1000)), 146)).toBeLessThan(0.03);
  });
  it('内側ほど、高い音ほど、針先の丸みが大きいほど、ずれが大きい', () => {
    const at = (f: number, tip: TipId, r: number): number => gapAt(grooveOf(cutTone(f), { tip: TIPS[tip].along }), r);
    for (const f of [1000, 3000, 10000]) expect(at(f, 'cone', 62)).toBeGreaterThan(at(f, 'cone', 146) * 2);
    expect(at(10000, 'cone', 62)).toBeGreaterThan(at(3000, 'cone', 62));
    expect(at(10000, 'cone', 62)).toBeGreaterThan(at(10000, 'oval', 62));
    expect(at(10000, 'oval', 62)).toBeGreaterThan(at(10000, 'line', 62));
  });
  it('傷とほこりで、ずれが大きくなる', () => {
    const cut = cutTone(1000),
      worst = (s: Partial<Shape>): number => {
        let m = 0;
        const g = grooveOf(cut, s);
        for (let i = 0; i < 360; i++) {
          const t = 2 + i * 0.005;
          m = Math.max(
            m,
            gapOf(
              WALLS.map((k) => heard(g, k, t, 441, true)),
              WALLS.map((k) => heard(g, k, t, 441)),
            ),
          );
        }
        return m;
      },
      clean = worst({});
    expect(worst({ scratch: true })).toBeGreaterThan(clean * 5);
    expect(worst({ dust: 0.85 })).toBeGreaterThan(clean * 3);
  });
  it('傷は 1 回転に 1 回、同じ角度で針に当たる', () => {
    const g = grooveOf(cutTone(1000), { scratch: true }),
      a = g.spot(10, 0) ?? 0,
      b = g.spot(a + 1.9, 0) ?? 0;
    expect(b - a).toBeCloseTo(1.8, 6);
    expect(g.dirt(0, a, speedAt(100))).toBeCloseTo(13, 6);
  });
});

describe('溝の図の名前', () => {
  it('音のない所を見分ける', () => {
    const wave = Float32Array.from({ length: FS * 2 }, (_, i) => 0.5 * Math.sin(i * 0.2)),
      g = grooveOf(cutSong(wave, wave));
    expect(g.quiet(LEAD / 2)).toBe(true);
    expect(g.quiet(LEAD + 1)).toBe(false);
  });
  it('見えている傷とほこりを、盛り上がりのある所に出す', () => {
    const g = grooveOf(cutTone(1000), { scratch: true, dust: 0.85 }),
      all = g.flaws(2, 5);
    expect(all.filter((f) => f.name === '傷').length).toBe(2);
    expect(all.length).toBeGreaterThan(4);
    for (const f of all) {
      expect(f.t).toBeGreaterThanOrEqual(2);
      expect(f.t).toBeLessThanOrEqual(5);
      expect(g.dirt(f.wall, f.t, speedAt(140))).toBeGreaterThan(3);
    }
    expect(grooveOf(cutTone(1000)).flaws(2, 5)).toEqual([]);
  });
});

describe('再生', () => {
  const run = (p: Pickup, n: number): [Float32Array, Float32Array] => {
    const out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
    p.run(out);
    return out;
  };
  const playing = (cut: Cut, rate = 1): Pickup => {
    const p = new Pickup(FS);
    p.take({ cut });
    p.take({ play: { rate, down: true, noise: 0, tau: 0.001 } });
    run(p, FS / 2);
    return p;
  };
  /** 0 をまたいだ回数から求めた高さ [Hz] */
  const pitch = (a: Float32Array): number => {
    let c = 0;
    for (let i = 1; i < a.length; i++) if (a[i - 1] < 0 && a[i] >= 0) c++;
    return (c * FS) / a.length;
  };
  it('1 kHz の盤が 1 kHz で鳴り、45 回転では 1.35 倍の高さになる', () => {
    const cut = cutTone(1000);
    expect(pitch(run(playing(cut), FS)[0])).toBeCloseTo(1000, -1);
    expect(pitch(run(playing(cut, 1.35), FS)[0])).toBeCloseTo(1350, -1);
  });
  it('片方の壁だけに刻むと、もう片方からは音が出ない', () => {
    const p = playing(cutTone(1000));
    p.take({ shape: { sides: [1, 0] } });
    run(p, FS / 2);
    const [l, r] = run(p, FS / 4);
    expect(rms(l)).toBeGreaterThan(0.1);
    expect(rms(r)).toBeLessThan(1e-3);
  });
  it('針を上げると無音になり、片面の終わりで止まる', () => {
    const p = playing(cutTone(1000));
    p.take({ seek: SIDE - 0.01 });
    run(p, FS / 10);
    expect(p.s).toBe(SIDE);
    p.take({ play: { down: false } });
    expect(rms(run(p, 512)[0])).toBe(0);
  });
  it('中心のずれによる速さの揺れは、内側ほど大きい', () => {
    const wide = (r: number): number => {
      const v = Array.from({ length: 180 }, (_, i) => sway({ ecc: 3, warp: 0 }, r, i / 100));
      return Math.max(...v) - Math.min(...v);
    };
    expect(wide(146)).toBeCloseTo(6 / 146, 3);
    expect(wide(60)).toBeCloseTo(6 / 60, 3);
  });
});

describe('溝の図に出す時刻', () => {
  /** 0.4 秒ごとに 0.1 秒だけ鳴る音 */
  const beat = Float32Array.from({ length: FS * 4 }, (_, i) =>
    i % (FS * 0.4) < FS * 0.1 ? 0.5 * Math.sin((2 * Math.PI * 1500 * i) / FS) : 0,
  );
  const v = new SlowView(grooveOf(cutSong(beat, beat)));
  it('再生中は、直前の 0.5 秒のうち音が鳴っている所を映す', () => {
    const now = LEAD + 1.15;
    v.rest(now);
    v.step(1 / 60, now, 1, true);
    expect(now - v.t).toBeLessThan(0.5);
    expect((v.t - LEAD) % 0.4).toBeLessThan(0.1);
  });
  it('止めている間は、針の下の溝を映す', () => {
    const now = LEAD + 1.15;
    v.rest(now);
    v.step(1 / 60, now, 0, true);
    expect(v.t).toBe(now);
  });
});

describe('アーム', () => {
  const run = (a: Arm, ready: boolean, sec: number): number | null => {
    for (let i = 0; i < sec * 60; i++) {
      const r = a.step(1 / 60, ready);
      if (r !== null) return r;
    }
    return null;
  };
  it('溝ができるまで盤の上で待ち、できたら下りる', () => {
    const a = new Arm();
    a.drop(START);
    expect(run(a, false, 6)).toBeNull();
    expect(a.r).toBeCloseTo(START, 1);
    expect(a.lift).toBeGreaterThan(0.9);
    expect(run(a, true, 3)).toBe(START);
  });
  it('戻すと、盤の外の元の所に着く', () => {
    const a = new Arm();
    a.r = 8;
    a.lift = 0;
    a.rest();
    run(a, true, 6);
    expect(a.r).toBeCloseTo(REST, 1);
    expect(a.lift).toBeCloseTo(0.35, 2);
    expect(a.busy).toBe(false);
  });
});

describe('拡大の度合い', () => {
  it('2 つの図が重なる所では止まらず、進む向きへ抜ける', () => {
    const mid = (FADE[0] + FADE[1]) / 2;
    expect(settle(mid, 0)).toBe(FADE[1]);
    expect(settle(mid, 1)).toBe(FADE[0]);
    expect(settle(0.2, 0)).toBe(0.2);
    expect(settle(3, 0)).toBe(1);
  });
  it('距離と拡大の度合いを相互に変換でき、対応するボタンを返す', () => {
    expect(uOf(distOf(0.37))).toBeCloseTo(0.37, 9);
    expect(stopAt(STOPS.tip)).toBe('tip');
    expect(stopAt(0.3)).toBe('');
    expect(zoomText(0)).toBe('×1.0');
  });
  it('溝の用意ができるまで、溝の図へ移る手前で待つ', () => {
    const c = new Camera();
    c.go(STOPS.groove, true, false);
    for (let i = 0; i < 900; i++) c.step(1 / 60, false);
    expect(c.u).toBeCloseTo(FADE[0], 6);
    for (let i = 0; i < 900; i++) c.step(1 / 60, true);
    expect(c.u).toBeCloseTo(STOPS.groove, 6);
  });
});

describe('映像の上のメニュー', () => {
  it('回転数の説明の「約 n 半音」が、計算した高さと合う', () => {
    for (const { v, note } of RPMS.slice(1)) {
      const said = Number(note.match(/約 (\d+) 半音/)?.[1]);
      expect(Math.round(12 * Math.log2(Number(v) / (100 / 3)))).toBe(said);
    }
  });
  it('針先の説明の半径が、計算に使う値と合う', () => {
    for (const { v, note } of TIP_ITEMS) expect(note).toContain(`半径 ${TIPS[v].along} µm`);
  });
  it('「音」の既定は初めの曲で、ファイルを選ぶ項目は値に含めない', () => {
    expect(SOURCES[0].v).toBe('jazz');
    expect(SOURCE_ITEMS.length).toBe(SOURCES.length + 1);
    expect(SOURCES.some((s) => s.v === SOURCE_ITEMS.at(-1)?.v)).toBe(false);
  });
});

describe('再生の状態の文', () => {
  it.each([
    [1, '元の高さ'],
    [1.35, '+5.2 半音'],
    [0.5, '−12.0 半音'],
  ])('速さ %d 倍の音の高さ', (rate, text) => {
    expect(pitchText(rate)).toBe(text);
  });
  it('時間を分と秒で書く', () => {
    expect(timeText(1138.2)).toBe('18 分 58 秒');
    expect(timeText(65)).toBe('1 分 05 秒');
  });
});
