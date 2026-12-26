/** 横顔の断面の形（描くのは figure.ts）。長さは cm で、x は前（右）、y は上。声道の断面の直径（tract.ts）から、舌・唇・あごを動かす */
import { diam, N, type Shape } from './tract';

export type P = readonly [number, number];
/** のどの後ろの壁と上あごの線の、管の番号と位置 */
const WALL: readonly [number, number, number][] = [
  [0, 0.95, -8.7],
  [2.5, 0.85, -7.8],
  [5, 0.6, -6.9],
  [8, 0.12, -5.8],
  [14, 0, -3.45],
  [20, 0.2, -1.15],
  [24, 0.95, 0.45],
  [28, 2.6, 1.75],
  [32, 4.35, 2.12],
  [36, 5.65, 1.7],
  [38.5, 6.2, 1],
  [40, 6.85, 0.45],
  [42, 7.5, 0.4],
  [44, 8.15, 0.5],
];
/** 3 次のなめらかな補間（Catmull-Rom。間隔は不ぞろいでよい） */
function smooth(k: readonly (readonly [number, number, number])[], t: number): [number, number] {
  let i = 0;
  while (i < k.length - 2 && t > k[i + 1][0]) i++;
  const a = k[i],
    b = k[i + 1],
    p = k[Math.max(0, i - 1)],
    q = k[Math.min(k.length - 1, i + 2)],
    h = b[0] - a[0],
    x = (t - a[0]) / h;
  return [1, 2].map((c) => {
    const m0 = ((b[c] - p[c]) / (b[0] - p[0])) * h,
      m1 = ((q[c] - a[c]) / (q[0] - a[0])) * h,
      x2 = x * x,
      x3 = x2 * x;
    return (2 * x3 - 3 * x2 + 1) * a[c] + (x3 - 2 * x2 + x) * m0 + (3 * x2 - 2 * x3) * b[c] + (x3 - x2) * m1;
  }) as [number, number];
}
const BASE = Array.from({ length: N + 1 }, (_, i) => smooth(WALL, i));
/** 断面を取る向き（外側から内側へ）。口の中では真下へそろえ、舌の先で線が込み合わないようにする */
const TURN: readonly [number, number, number][] = [
  [0, 1, 0],
  [8, 1, 0.02],
  [15, 1, -0.06],
  [20, 0.93, -0.36],
  [25, 0.62, -0.78],
  [30, 0.24, -0.97],
  [35, 0.1, -1],
  [40, 0.06, -1],
  [44, 0, -1],
];
const NORMAL = BASE.map((_, i): P => {
  const [x, y] = smooth(TURN, i),
    m = Math.hypot(x, y);
  return [x / m, y / m];
});
/** 断面の直径から、横から見た幅 [cm] */
export const width = (d: number): number => (0.92 * d) / Math.sqrt(1 + (d / 4.4) ** 2);
/**
 * 口の前のほうの、縦の開きの倍率。断面積が同じでも、「い」のように横へ引いた口は平たく、「あ」のように
 * あごを下げた口は縦に長い。q1 は負で舌が前、正で後ろ・下
 */
const tall = (s: Shape): number =>
  s.q1 < 0
    ? Math.max(0.62, 1 + 0.062 * s.q1)
    : 1 + Math.min(0.42, 0.115 * s.q1) * Math.min(1, Math.max(0, (s.lip - 0.6) / 0.35));

export interface Head {
  /** 声道の外側（のどの後ろの壁・上あご）と内側（舌・下くちびる）。N + 1 点ずつ */
  out: P[];
  inn: P[];
  /** あごの下がり [cm] */
  jaw: number;
  /** 唇の突き出し [cm] */
  push: number;
}
export function headOf(s: Shape, d: ArrayLike<number> = diam(s)): Head {
  const push = 0.95 * Math.max(0, 1 - s.lip),
    out: P[] = [],
    inn: P[] = [],
    ta = tall(s);
  for (let i = 0; i <= N; i++) {
    const w =
        width((d[Math.max(0, i - 1)] + d[Math.min(N - 1, i)]) / 2) *
        (1 + (ta - 1) * Math.min(1, Math.max(0, (i - 31) / 6))),
      k = Math.max(0, (i - 40) / 4),
      /* 唇の開きは、上くちびるも 3 割ほど動く */
      up = k * 0.3 * (w - 1.2),
      x = BASE[i][0] + push * k,
      y = BASE[i][1] + up;
    out.push([x, y]);
    inn.push([x + NORMAL[i][0] * w, y + NORMAL[i][1] * w]);
  }
  return { out, inn, jaw: -0.95 - inn[40][1], push };
}

/** 線を受け取るもの。画面では Path2D、しくみの図（how.ts）では SVG の文字列 */
export type Pen = Pick<Path2D, 'moveTo' | 'lineTo' | 'bezierCurveTo' | 'closePath'>;
/** 点を通るなめらかな線を足す */
function curve(c: Pen, p: readonly P[], start: boolean): void {
  if (start) c.moveTo(p[0][0], p[0][1]);
  else c.lineTo(p[0][0], p[0][1]);
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      e = p[i + 1],
      f = p[Math.min(p.length - 1, i + 2)];
    c.bezierCurveTo(
      b[0] + (e[0] - a[0]) / 6,
      b[1] + (e[1] - a[1]) / 6,
      e[0] - (f[0] - b[0]) / 6,
      e[1] - (f[1] - b[1]) / 6,
      e[0],
      e[1],
    );
  }
}
/** 写し方: cm → 画素 */
export interface View {
  /** 1 cm の画素数と、原点の位置 */
  k: number;
  x: number;
  y: number;
}
export const toPx = (v: View, p: P): P => [v.x + p[0] * v.k, v.y - p[1] * v.k];

/** 声道の輪郭（切り抜く形） */
export function tractPath<T extends Pen>(h: Head, c: T): T {
  curve(c, h.out, true);
  curve(c, [...h.inn].reverse(), false);
  c.closePath();
  return c;
}
/** 顔の輪郭。上・左・下は図の外まで伸ばす */
export function facePath<T extends Pen>(h: Head, c: T): T {
  const j = h.jaw,
    u = h.out[N],
    l = h.inn[N],
    q = h.push * 0.7;
  c.moveTo(-60, -16);
  c.lineTo(-60, 14);
  c.lineTo(6.3, 14);
  curve(
    c,
    [
      [6.6, 9.5],
      [7.1, 7],
      [7.05, 5.9],
      [7.75, 4.7],
      [8.7, 3.5],
      [9.35, 2.95],
      [9.2, 2.4],
      [8.45, 2.2],
      [8.25 + q * 0.4, 1.85],
      [8.45 + q, 1.35 + (u[1] - 0.5) * 0.6],
      [8.62 + q * 1.25, 0.95 + (u[1] - 0.5) * 0.9],
      [8.42 + q * 1.3, 0.58 + (u[1] - 0.5)],
      [u[0], u[1]],
    ],
    false,
  );
  /* 口の開き */
  c.lineTo(l[0], l[1]);
  curve(
    c,
    [
      [l[0], l[1]],
      [l[0] + 0.3, l[1] - 0.05],
      [l[0] + 0.42, l[1] - 0.45],
      [l[0] + 0.12, l[1] - 0.95],
      [7.72, -1.95 - j],
      [7.85, -2.75 - j],
      [7.7, -3.5 - j],
      [6.9, -4.1 - j * 0.95],
      [5.4, -4.5 - j * 0.7],
      [4.1, -5 - j * 0.4],
      [3.35, -5.9 - j * 0.1],
      [3.35, -7.2],
      [3.15, -8.6],
      [3.05, -10.5],
      [3.1, -16],
    ],
    false,
  );
  c.closePath();
  return c;
}
/** 舌の輪郭 */
export function tonguePath<T extends Pen>(h: Head, c: T): T {
  const j = h.jaw,
    tip = h.inn[38];
  curve(c, h.inn.slice(8, 39), true);
  curve(
    c,
    [
      tip,
      [tip[0] + 0.14, tip[1] - 0.35],
      [tip[0] - 0.1, tip[1] - 0.85],
      [tip[0] - 0.8, tip[1] - 1.45],
      [5, -3.1 - j * 0.6],
      [3.4, -4 - j * 0.3],
      [h.inn[8][0] + 0.55, -5.5],
      h.inn[8],
    ],
    false,
  );
  c.closePath();
  return c;
}
/** のどから鼻の穴までの、鼻への通り道 */
const WAY: P[] = [
  [0.42, -0.9],
  [0.34, 0.2],
  [0.4, 1.6],
  [1.25, 3.2],
  [3.2, 3.85],
  [6, 3.75],
  [8, 3.1],
];
export function wayPath<T extends Pen>(c: T): T {
  curve(c, WAY, true);
  c.lineTo(8.8, 2);
  return c;
}
