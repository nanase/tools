/** 間欠泉: 縦穴に水が溜まり、下から温まって噴き上がり、空になる。止まった絵は、噴き上がっているところ */
import { clamp } from '../../num/clamp';
import { ease, gbDot, hn, mod, P, pl, r1, TAU } from '../draw';

export const loop = 6;

type Pt = [number, number];

/** 縦穴の輪郭の点: 深さ、左の壁、右の壁 */
type Wall = readonly [number, number, number];

const span = (prof: readonly Wall[], y: number): Pt => {
  for (let i = 1; i < prof.length; i++) {
    const a = prof[i - 1],
      b = prof[i];
    if (y <= b[0]) {
      const u = Math.max(0, (y - a[0]) / (b[0] - a[0])),
        v = u * u * (3 - 2 * u);
      return [a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v];
    }
  }
  const z = prof[prof.length - 1];
  return [z[1], z[2]];
};

/** 縦穴の from より下の形（閉じた輪郭） */
const pipe = (prof: readonly Wall[], from: number): string => {
  const to = prof[prof.length - 1][0],
    n = Math.max(2, Math.ceil((to - from) / 1.2)),
    L: Pt[] = [],
    R: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const y = from + ((to - from) * i) / n,
      [l, r] = span(prof, y);
    L.push([l, y]);
    R.unshift([r, y]);
  }
  return `${pl([...L, ...R])}Z`;
};

/** 噴き上がる水。まっすぐ上がる中央の水と、弧を描いて落ちる左右の水。h は高さ、w は左右の広がり、p は 0〜1 で 1 周する動き */
const plume = (x: number, y0: number, h: number, w: number, p: number): string => {
  if (h < 1.5) return '';
  let s = P(
    'fb',
    `M${r1(x - 1.6)} ${r1(y0)}Q${r1(x - 1.8)} ${r1(y0 - h * 0.7)} ${r1(x - 0.42 * w)} ${r1(y0 - h * 0.86)}Q${r1(x)} ${r1(y0 - h * 1.08)} ${r1(x + 0.42 * w)} ${r1(y0 - h * 0.86)}Q${r1(x + 1.8)} ${r1(y0 - h * 0.7)} ${r1(x + 1.6)} ${r1(y0)}Z`,
    ' opacity=".35"',
  );
  /* [横の広がり, 高さ, 落ちる長さ] */
  const J: [number, number, number][] = [
    [1, 0.78, 0.86],
    [0.5, 0.95, 0.72],
  ];
  let d = `M${r1(x)} ${r1(y0)}V${r1(y0 - h * (0.94 + 0.06 * Math.sin(TAU * p * 6)))}`;
  J.forEach(([a, b, e], j) => {
    for (const dir of [-1, 1]) {
      const ph = TAU * (p * 6 + 0.31 * j + (dir > 0 ? 0.43 : 0)),
        H = h * b * (1 + 0.05 * Math.sin(ph)),
        end = e + 0.05 * Math.sin(ph + 2),
        at = (q: number): Pt => [
          x + dir * a * w * Math.max(0, (q - 0.1) / 0.9) ** 1.4,
          y0 - H * (1 - (1 - q / 0.55) ** 2),
        ],
        q: Pt[] = [];
      for (let i = 0; i <= 12; i++) q.push(at(0.16 + ((end - 0.16) * i) / 12));
      d += pl(q);
      for (let k = 0; k < 2; k++) {
        const u = mod(p * 6 + hn(j * 4 + k * 2 + dir + 1), 1),
          [X, Y] = at(end + 0.06 + u * (1.02 - end));
        if (Y < y0) s += `<g opacity="${r1(Math.min(1, u * 6, (1 - u) * 5))}">${gbDot('fb', X, Y, 0.9)}</g>`;
      }
    }
  });
  return s + P('b', d);
};

/** 湯気。水の上から横へたなびく雲。1 つの輪郭にまとめて描く */
const steam = (x: number, y: number, k: number, p: number, dir = 1): string => {
  if (k < 0.05) return '';
  let c = '',
    f = '';
  [
    [0, 0, 4.2],
    [6, -1.6, 4.8],
    [12, -0.4, 4.2],
    [17, 0.8, 3.2],
  ].forEach(([dx, dy, r], i) => {
    const a = TAU * (p * 2 + 0.27 * i),
      z: Pt = [x + dir * (dx + 0.6 * Math.cos(a)) * (0.6 + 0.4 * k), y + dy + 0.7 * Math.sin(a)],
      R = r1((r + 0.5 * Math.sin(a + 1)) * (0.5 + 0.5 * k));
    c += gbDot('c', z[0], z[1], R);
    f += gbDot('hd', z[0], z[1], R);
  });
  return `<g opacity="${r1(0.9 * Math.min(1, 1.6 * k))}">${c}${f}</g>`;
};

const X = 60,
  /** 口、狭い所、上の広がり、くびれ、下の広がり、底 */
  PROF: Wall[] = [
    [24, 56.6, 63.4],
    [28, 58, 61.6],
    [32, 56.3, 64],
    [36, 57, 63],
    [41, 55.6, 63.4],
    [46, 57, 62],
  ],
  WALL = pipe(PROF, 23.6),
  /** 横の空洞の、深さ y より下の形 */
  cave = (y: number): string => {
    const L: [number, number][] = [],
      R: [number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const v = y + ((45.6 - y) * i) / 12,
        w = 9.6 * Math.sqrt(Math.max(0, 1 - ((v - 40.4) / 5.2) ** 2));
      L.push([40 - w - 0.4 * Math.sin(v * 1.7), v]);
      R.unshift([40 + w + 0.5 * Math.sin(v * 1.3), v]);
    }
    return `${pl([...L, ...R])}Z`;
  },
  /** 縦穴と空洞をつなぐ通り道 */
  neck = (y: number, x: number): string => `M48 ${r1(y)}V41.500H${x}V${r1(y)}Z`,
  CAVE = cave(35.2) + neck(38, 58),
  tree = (x: number, y: number, h: number): string =>
    `M${x} ${y}V${y - 2}M${x - 3.6} ${y - 2}L${x} ${y - h}L${x + 3.6} ${y - 2}Z`,
  STILL =
    P('c', `${tree(12, 30.6, 14)}${tree(21, 30, 10)}${tree(101, 30, 11)}${tree(110, 30.6, 15)}`) +
    P('c', 'M4 31Q34 30 50 25Q55 23.500 56.600 23.500M63.400 23.500Q65 23.500 70 25Q86 30 116 31');

export function art(t: number): string {
  const u = mod(t + 3.9, loop),
    p = mod(t, loop) / loop,
    up = ease((u - 3.1) / 0.5) * (1 - ease((u - 5) / 0.7)),
    /* しぶき: 噴き上がる前に小さく 1 回 */
    spit = u > 2.5 && u < 3.05 ? Math.sin((Math.PI * (u - 2.5)) / 0.55) : 0,
    fill = u < 3.3 ? ease(u / 1.9) : 1 - ease((u - 3.4) / 2.6),
    top = 44 - 17.5 * fill,
    hot = u < 5.4 ? clamp((u - 0.3) / 2.6, 0, 1) : 1 - (u - 5.4) / 0.6;
  let s = steam(X + 6, 7.5, up, p) + STILL + P('c w', WALL + CAVE) + P('hd', WALL + CAVE);
  s += `<g opacity="${r1(0.35 * up)}">${P('fb', WALL)}</g><g opacity=".55">${P('fb', pipe(PROF, top) + cave(Math.max(35.2, top)) + (top < 41 ? neck(Math.max(38, top), 56.8) : ''))}</g>`;
  if (hot > 0.05) s += P('ka', pipe(PROF, Math.max(top, 46 - 11 * hot)));
  for (let i = 0; i < 6; i++) {
    const v = mod(p * 6 + hn(i + 3), 1),
      y = 45 - v * (45 - top);
    if (hot > 0.3) s += gbDot('hd', X + 1.6 * Math.sin(9 * v + i), y, r1(0.5 + 0.5 * v));
  }
  return s + plume(X, 24, 21.5 * up + 6 * spit, 3 + 7.5 * up, p);
}
