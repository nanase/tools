import { mod, P, r1, TAU } from '../draw';

export const loop = 2;

/* マイクロフォン: 斜め前から見た手持ちのマイク。左から音が届き、右の端から電気の信号が出る。
   形は実物の寸法 [mm]（全長 162・頭の直径 51）を投影して描く。u は頭の先からの距離、w は画面の中で軸に直角な向き、n は手前の向き */
type Pt = readonly [number, number];
/** 頭の先の位置・1 mm の大きさ・軸の向き [rad]・頭が手前へ来る割合 */
const X0 = 26,
  Y0 = 18.5,
  SIZE = 0.47,
  COS = Math.cos(0.22),
  SIN = Math.sin(0.22),
  LEAN = 0.46,
  FLAT = Math.sqrt(1 - LEAN * LEAN),
  /** 頭のつばの位置と半径、首の位置、差し込んだプラグの端 */
  RIM = 25,
  R = 25.5,
  NECK = 43,
  END = 180;
const at = (u: number, w: number, n = 0): Pt => {
    const l = (u * FLAT + n * LEAN) * SIZE,
      m = w * SIZE;
    return [X0 + l * COS - m * SIN, Y0 + l * SIN + m * COS];
  },
  line = (p: readonly Pt[]): string => `M${p.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}`,
  shape = (c: string, p: readonly Pt[]): string => P(c, `${line(p)}Z`),
  /** 軸に直角な円の弧。角は 0 が +w、90° が手前 */
  arc = (u: number, r: number, from: number, to: number, n = 14): Pt[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const q = from + ((to - from) * i) / n;
      return at(u, r * Math.cos(q), r * Math.sin(q));
    }),
  /** 軸のまわりに回した形の輪郭。p は [u, 半径] の並び */
  solid = (p: readonly Pt[]): Pt[] => {
    const [a, z] = [p[0], p[p.length - 1]];
    return [
      ...arc(a[0], a[1], Math.PI, TAU),
      ...p.slice(1).map(([u, r]) => at(u, r)),
      ...arc(z[0], z[1], 0, Math.PI),
      ...p
        .slice(0, -1)
        .reverse()
        .map(([u, r]) => at(u, -r)),
    ];
  },
  /** 手前の面に付くスイッチ */
  key = (u0: number, u1: number, h: number): Pt[] => [at(u0, -h, 13), at(u1, -h, 13), at(u1, h, 13), at(u0, h, 13)],
  /** 金網の頭の半径。前は半球で、後ろは首へすぼまる */
  head = (u: number): number =>
    u <= RIM
      ? R * Math.sqrt(Math.max(0, 1 - ((RIM - u) / RIM) ** 2))
      : 18 + (R - 18) * Math.sqrt(Math.max(0, 1 - ((u - RIM) / (NECK - RIM)) ** 2.3));

/** 頭の輪郭: 向きごとに、円の列のいちばん外の点を拾う */
function rim(): Pt[] {
  const all: Pt[] = [],
    out: Pt[] = [];
  for (let u = 0; u <= NECK; u += 0.5) all.push(...arc(u, head(u), 0, TAU, 60));
  for (let i = 0; i < 72; i++) {
    const c = Math.cos((i / 72) * TAU),
      s = Math.sin((i / 72) * TAU);
    let far = -Infinity,
      p = all[0];
    for (const q of all) {
      const d = q[0] * c + q[1] * s;
      if (d > far) [far, p] = [d, q];
    }
    const last = out.at(-1);
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.15) out.push(p);
  }
  return out;
}
/** 金網: 斜め 2 方向の面で頭を切った線のうち、見える側 */
function net(): string {
  let d = '',
    run: Pt[] = [];
  const cut = (): void => {
    if (run.length > 4) d += line(run.filter((_, i) => i % 4 === 0 || i === run.length - 1));
    run = [];
  };
  for (const way of [1, -1])
    for (let k = -6; k <= 6; k++) {
      const off = (k + 0.5) * 8.5;
      /* 手前の面を端から端へ、続けて向こう側の面を戻る。軸が傾いているので、頭の先では向こう側の面も見える */
      for (const side of [1, -1])
        for (let i = -88; i <= 88; i++) {
          const h = side * i * 0.5,
            u = RIM + (off + h) * Math.SQRT1_2,
            w = way * (h - off) * Math.SQRT1_2;
          if (u < 0 || u > NECK || Math.abs(w) >= head(u)) continue;
          const n = side * Math.sqrt(head(u) ** 2 - w * w),
            [a, b] = [Math.max(0, u - 0.4), Math.min(NECK, u + 0.4)],
            slope = (head(b) - head(a)) / 0.8;
          if (n * FLAT + head(u) * slope * LEAN < 0) cut();
          else run.push(at(u, w, n));
        }
      cut();
    }
  return d;
}
const BODY: Pt[] = [
    [48, 17],
    [66, 16.2],
    [100, 13.8],
    [130, 12.4],
    [162, 11.5],
  ],
  MIC =
    shape(
      'fc',
      solid([
        [162, 9.4],
        [END - 9, 9.4],
        [END - 6, 6.5],
        [END, 5],
      ]),
    ) +
    /* 胴とプラグの間のすき間 */
    shape('hd', solid([...BODY.slice(0, -1), [164.5, 11.5]])) +
    shape('fc', solid(BODY)) +
    shape('hd', key(88, 110, 4.2)) +
    shape('fc', key(90.5, 99, 2)) +
    shape(
      'hd',
      solid([
        [41, 18.6],
        [49.5, 18],
      ]),
    ) +
    shape(
      'c',
      solid([
        [44, 17.6],
        [48, 17.2],
      ]),
    ) +
    shape('fs', rim()) +
    P('c t', net(), ' opacity=".62"') +
    /* つば */
    shape('fs', [...arc(RIM - 1.6, R + 0.9, 0, Math.PI, 20), ...arc(RIM + 2, R + 0.9, Math.PI, 0, 20)]),
  [X1, Y1] = at(END, 0, 4);

export function art(t: number): string {
  const waves = [0, 1, 2].map((n) => {
      const u = mod(t / loop + n / 3, 1),
        r = 8 + 18 * u,
        x = r1(r * Math.cos(0.62)),
        y = r * Math.sin(0.62);
      return P(
        'a',
        `M${x} ${r1(20 - y)}A${r1(r)} ${r1(r)} 0 0 1 ${x} ${r1(20 + y)}`,
        ` opacity="${r1(Math.min(1, 5 * u, 4 * (1 - u)))}"`,
      );
    }),
    from = X1 + 1,
    volt = Array.from({ length: 41 }, (_, i): Pt => {
      const x = from + ((118 - from) * i) / 40,
        d = x - from;
      return [x, Y1 - Math.min(1, d / 6) * 5 * Math.sin(TAU * (d / 11 - t))];
    });
  return waves.join('') + MIC + P('b', line(volt));
}
