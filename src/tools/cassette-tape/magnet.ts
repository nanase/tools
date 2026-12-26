/**
 * 録る: ヘッドの磁界を掛けた後に、磁性体に残る磁気の強さ。
 * 強さは基準の磁気（250 nWb/m）を 1 とする。値の出どころは SOURCES.md
 */
const TAU = 2 * Math.PI;

/** ふつうの録音で、曲のいちばん大きい所をどれだけの磁気にするか（基準から +2.3 dB） */
export const NORMAL = 1.3;
/** 315 Hz で 3 次の歪みが 3 % になる強さ（基準から +2.2 dB。Fox C90 の仕様書） */
const MOL = 1.288;

/** 表の目盛りの数と、表に入れる磁界の上限 */
const N = 1024,
  TOP = 16;
/** 磁界 h で向きの変わる粒の割合。粒ごとに、向きの変わる強さが 1 のまわりに散らばる */
const flip = (h: number): number => {
  const w = 0.3,
    s = (a: number): number => 1 / (1 + Math.exp((-2 * (a - 1)) / w));
  return h >= 0 ? s(h) - s(0) : s(0) - s(-h);
};
/** バイアスの大きさ（向きの変わる強さの何倍か）と、1 周期を分ける数 */
const SWING = 2.2,
  PARTS = 48;
/** バイアスの 1 周期の間、音の磁界 h が粒の向きを片寄らせる割合。b は標準を 1 としたバイアス */
const biased = (h: number, b: number): number => {
  let v = 0;
  for (let i = 0; i < PARTS; i++) v += flip(h + SWING * b * Math.sin(((i + 0.5) / PARTS) * TAU));
  return v / PARTS;
};
/** 大きさ a の正弦波を通したときの、3 次の歪みの割合 */
export function third(f: (x: number) => number, a: number): number {
  let c1 = 0,
    c3 = 0;
  for (let i = 0; i < 128; i++) {
    const t = ((i + 0.5) / 128) * TAU,
      y = f(a * Math.sin(t));
    c1 += y * Math.sin(t);
    c3 += y * Math.sin(3 * t);
  }
  return Math.abs(c3 / c1);
}
/** 標準のバイアスで傾きが 1 になり、MOL で 3 % の歪みになるように、磁界と磁気の目盛りを合わせる */
const SCALE = (() => {
  let a = 0.2;
  while (third((x) => biased(x, 1), a) < 0.03 && a < 6) a += 0.02;
  const k = a / MOL;
  return { k, g: 0.02 / biased(0.02 * k, 1) };
})();

type Curve = Float32Array;
const curves = new Map<number, Curve>();
/** バイアス [%] ごとの、磁界と残る磁気の表 */
export function curveOf(bias: number): Curve {
  const key = Math.round(bias);
  let c = curves.get(key);
  if (!c) {
    c = Float32Array.from({ length: N + 2 }, (_, i) => SCALE.g * biased((i / N) * TOP * SCALE.k, key / 100));
    curves.set(key, c);
  }
  return c;
}
/** 磁界 h を掛けた後に残る磁気 */
export function magnet(h: number, c: Curve): number {
  const a = Math.min(TOP, Math.abs(h)) * (N / TOP),
    i = Math.min(N, Math.floor(a)),
    v = c[i] + (c[i + 1] - c[i]) * (a - i);
  return h < 0 ? -v : v;
}
/** 標準のバイアスで残る磁気の上限 */
export const LIMIT = magnet(TOP, curveOf(100));

const makeups = new Map<number, number>();
/** バイアスを替えても、中くらいの音が標準のバイアスのときと同じ大きさで聞こえる再生の倍率 */
export function makeup(bias: number): number {
  if (bias === 100) return 1;
  let g = makeups.get(bias);
  if (!g) {
    const c = curveOf(bias),
      a = 0.8 * NORMAL;
    let v = 0;
    for (let i = 0; i < 64; i++) {
      const q = Math.sin(((i + 0.5) / 64) * TAU);
      v += magnet(a * q, c) * q;
    }
    g = a / (v / 32);
    makeups.set(bias, g);
  }
  return g;
}
