/** ドラムセットの音の計算: 楽器ごとの波形の特徴と、設定の効き方、図に使う面の動き */
import { describe, expect, it } from 'vitest';
import { besselJ, dJ, zerosDJ, zerosJ } from '../src/tools/drum-kit/syn/bessel';
import { PLAIN, type SoundId, type Tune, wave } from '../src/tools/drum-kit/syn/kit';
import { scan } from '../src/tools/drum-kit/syn/scan';
import { type Feats, feats } from './helpers/drum-feats';

const make = (id: SoundId, at: number, s: number, tune: Partial<Tune> = {}, seed = 0): Feats =>
  feats(wave(id, at, s, seed, { ...PLAIN, ...tune }).x);

describe('ベッセル関数', () => {
  it('零点は数表の値になる', () => {
    const near = (a: number[], b: number[]): void =>
      b.forEach((v, i) => {
        expect(a[i]).toBeCloseTo(v, 4);
      });
    near(zerosJ(0, 9), [2.40483, 5.52008, 8.65373]);
    near(zerosJ(1, 11), [3.83171, 7.01559, 10.17347]);
    near(zerosJ(5, 13), [8.77148, 12.3386]);
    near(zerosDJ(1, 9), [1.84118, 5.33144, 8.53632]);
  });
  it('零点では値が、微分の零点では傾きが 0 になる', () => {
    for (const m of [0, 2, 7]) {
      for (const x of zerosJ(m, 20)) expect(Math.abs(besselJ(m, x))).toBeLessThan(1e-6);
      for (const x of zerosDJ(m, 20).filter((v) => v > 0)) expect(Math.abs(dJ(m, x))).toBeLessThan(1e-6);
    }
  });
});

/**
 * 1 打ごとの期待値。響き線がはね返る動きやモードの多い音は、入力の丸めの差でも後の値が変わる。入力を 1e-12〜1e-6 倍
 * ずらして測ると、スネアの縁だけは最大が 1 dB、重心が 7 % 変わり、ほかは 0.11 dB・3 % までだった。許容幅はこれに合わせる。
 * top が null の音は、ほぼ同じ強さの山が 2 つあり、順番が入れ替わる
 */
const TIGHT = { len: 0.02, peak: 0.15, mid: 0.01, top: 6 },
  FAIR = { len: 0.25, peak: 0.2, mid: 0.045, top: 15 },
  LOOSE = { len: 0.25, peak: 1.6, mid: 0.1, top: 15 };
type Row = [name: string, id: SoundId, at: number, s: number, Omit<Feats, 'top'> & { top: number | null }];
const row = (
  name: string,
  id: SoundId,
  at: number,
  s: number,
  len: number,
  peak: number,
  mid: number,
  top: number | null,
): Row => [name, id, at, s, { len, peak, mid, top }];
const ROWS: Row[] = [
  row('バスドラム', 'k22', 0.055, 0.5, 1.6, -16.4, 74, 53),
  row('バスドラム', 'k22', 0.055, 1, 1.6, -5.4, 88, 56),
  row('スネア 中央', 'sn', 0.08, 0.5, 0.8, -3.7, 341, 255),
  row('スネア 中央', 'sn', 0.08, 1, 0.65, 3.1, 315, 239),
  row('スネア 縁の近く', 'sn', 0.86, 0.5, 1.42, -12.7, 530, 489),
  row('スネア 縁の近く', 'sn', 0.86, 1, 1.45, -2.5, 635, 680),
  row('スネア 響き線オフ', 'sno', 0.08, 0.5, 0.6, -2.1, 269, 237),
  row('スネア 響き線オフ', 'sno', 0.08, 1, 0.64, 4.2, 278, 234),
  row('ハイタム 中央', 't1', 0.08, 0.5, 1.62, -4.0, 264, 211),
  row('ハイタム 中央', 't1', 0.08, 1, 1.57, 5.5, 292, 211),
  row('ロータム 中央', 't2', 0.08, 0.5, 1.71, -1.6, 250, 176),
  row('ロータム 中央', 't2', 0.08, 1, 1.73, 6.1, 276, 176),
  row('フロアタム 中央', 'fl', 0.08, 0.5, 2, -6.2, 147, 94),
  row('フロアタム 中央', 'fl', 0.08, 1, 2, 3.9, 169, 94),
  row('ハイハット クローズ', 'hc', 0.9, 0.5, 0.4, -12.4, 4026, 258),
  row('ハイハット クローズ', 'hc', 0.9, 1, 0.47, -2.8, 6222, 258),
  row('ハイハット ハーフオープン', 'hh', 0.9, 0.5, 1.47, -13.4, 4606, 419),
  row('ハイハット ハーフオープン', 'hh', 0.9, 1, 1.66, -9.5, 4724, 419),
  row('ハイハット オープン', 'ho', 0.9, 0.5, 4.07, -14.6, 3143, 905),
  row('ハイハット オープン', 'ho', 0.9, 1, 4.24, -6.3, 3382, 656),
  row('ハイハット ペダル', 'hp', 0.7, 0.5, 0.49, -20.7, 1880, 234),
  row('ハイハット ペダル', 'hp', 0.7, 1, 0.51, -15.6, 675, 287),
  row('クラッシュ エッジ', 'cr', 0.94, 0.5, 5, -16.2, 1505, 483),
  row('クラッシュ エッジ', 'cr', 0.94, 1, 5, -7.6, 2426, 3800),
  row('ライド ボウ', 'rd', 0.62, 0.5, 5, -9.0, 6532, null),
  row('ライド ボウ', 'rd', 0.62, 1, 5, -2.6, 5740, null),
  row('ライド カップ', 'rd', 0.2, 0.5, 5, -11.9, 5242, null),
  row('ライド カップ', 'rd', 0.2, 1, 5, -8.2, 3302, 2391),
];
const CHAOTIC: readonly SoundId[] = ['sn', 'ho', 'hp', 'rd'];
describe('1 打の波形', () => {
  it.each(ROWS)('%s（%s・場所 %d・強さ %d）の長さ・最大・重心・一番強い高さ', (_, id, at, s, want) => {
    const f = make(id, at, s),
      tol = !CHAOTIC.includes(id) ? TIGHT : id === 'sn' && at > 0.8 ? LOOSE : FAIR;
    expect(Math.abs(f.len - want.len), '長さ').toBeLessThan(tol.len);
    expect(Math.abs(f.peak - want.peak), '最大').toBeLessThan(tol.peak);
    expect(Math.abs(f.mid / want.mid - 1), '重心').toBeLessThan(tol.mid);
    if (want.top !== null) expect(Math.abs(f.top - want.top), '一番強い高さ').toBeLessThan(tol.top);
  });
  it('終わりは 0 で、はじめも小さな値から立ち上がる', () => {
    for (const id of ['k22', 'hc', 'cr'] as const) {
      const { x } = wave(id, 0.9, 1, 0, PLAIN);
      expect(Math.abs(x[0])).toBeLessThan(1e-3);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-4);
    }
  });
  it('前に計算した音に関係なく、同じ設定なら同じ波形になる', () => {
    const first = wave('t2', 0.35, 0.5, 1, PLAIN).x;
    wave('sno', 0.86, 1, 0, { ...PLAIN, ten: 1.26 });
    expect(wave('t2', 0.35, 0.5, 1, PLAIN).x).toEqual(first);
  });
  it('seed を変えると、大きさはほとんど同じで波形が変わる', () => {
    const a = wave('t2', 0.08, 0.5, 0, PLAIN).x,
      b = wave('t2', 0.08, 0.5, 1, PLAIN).x;
    expect(a).not.toEqual(b);
    expect(Math.abs(feats(a).peak - feats(b).peak)).toBeLessThan(2);
  });
});

describe('楽器ごとの設定', () => {
  it('太鼓の高さは、張りの倍率に比例する', () => {
    /* 胴の空気は張りを変えても同じなので、比は倍率より少し 1 に近くなる */
    const base = make('t2', 0.08, 0.5).top;
    for (const n of [-4, 4]) {
      const want = 2 ** (n / 12),
        got = make('t2', 0.08, 0.5, { ten: want }).top / base;
      expect(Math.abs(got / want - 1)).toBeLessThan(0.05);
    }
  });
  it('余韻の倍率を小さくすると、どの楽器の音も短くなる', () => {
    for (const [id, at] of [
      ['t2', 0.08],
      ['sno', 0.08],
      ['hh', 0.9],
    ] as const)
      expect(make(id, at, 0.5, { dur: 0.5 }).len).toBeLessThan(make(id, at, 0.5).len * 0.85);
  });
  it('響き線の音量は、響き線のある音だけを変える', () => {
    expect(make('sn', 0.08, 0.5, { wire: 2 }).mid).toBeGreaterThan(make('sn', 0.08, 0.5).mid);
    expect(wave('sno', 0.08, 0.5, 0, { ...PLAIN, wire: 2 }).x).toEqual(wave('sno', 0.08, 0.5, 0, PLAIN).x);
  });
});

describe('面の動き', () => {
  /** 周方向の波の数ごとの、動きの大きさ */
  const parts = (id: SoundId, at: number, hole = 0): number[] => {
    const { p, N, NM, NR } = scan(id, at, 0.5, hole, PLAIN);
    return Array.from({ length: NM }, (_, m) => {
      let e = 0;
      for (let t = 0; t < N; t++) for (let i = 0; i < NR; i++) e += p[(t * NM + m) * NR + i] ** 2;
      return e;
    });
  };
  it('太鼓の縁は動かない', () => {
    const { p, N, NM, NR, max } = scan('t2', 0.35, 0.5, 0, PLAIN);
    for (let t = 0; t < N; t += 50)
      for (let m = 0; m < NM; m++) expect(Math.abs(p[(t * NM + m) * NR + NR - 1])).toBeLessThan(max * 1e-6);
  });
  it('中央を叩くと全体が一緒に動き、縁の近くを叩くと周方向の波が増える', () => {
    const share = (at: number): number => {
      const e = parts('t2', at);
      return e[0] / e.reduce((a, b) => a + b);
    };
    expect(share(0.06)).toBeGreaterThan(0.8);
    expect(share(0.8)).toBeLessThan(0.5);
  });
  it('表示する長さは、計算した範囲に収まる', () => {
    for (const [id, at] of [
      ['k22', 0.055],
      ['sn', 0.8],
      ['hc', 0.9],
      ['cr', 0.94],
    ] as const) {
      const s = scan(id, at, 0.5, 0.02, PLAIN);
      expect(s.end).toBeGreaterThan(0);
      expect(s.end).toBeLessThanOrEqual(s.N * s.dt);
      expect(s.max).toBeGreaterThan(0);
    }
  });
});
