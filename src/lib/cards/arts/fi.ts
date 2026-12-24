/** フィルムの現像: 1 コマのフィルムと、その一点を拡大した丸い窓。結晶が銀に変わるにつれて、ネガの像が濃くなる */
import { ease, gbDot, mod, P, pl, r1, TAU } from '../draw';

type Pt = [number, number];
export const loop = 6.5;
/** 塗りだけの面 */
const FLAT = ' style="stroke:none"';
const shade = (d: string, o: number): string => P('pd', d, `${FLAT} opacity="${o.toFixed(2)}"`);

/** 結晶の位置・大きさ・向き・銀に変わり始める時刻（変わらないものは 0） */
const GRAINS = [
  [84.5, 15.2, 5, 0.2, 0.9],
  [96, 11.5, 4.4, 0.7, 0],
  [105.5, 19, 4.8, 0.1, 1.5],
  [91, 23.5, 5.4, 0.5, 1.9],
  [79.5, 27, 4.3, 0.9, 0],
  [102, 30.5, 5.2, 0.3, 1.1],
  [87.5, 35, 5, 0.8, 2.6],
  [97.5, 38.8, 3.8, 0.4, 0],
] as const;
/** 六角の結晶 */
function crystal(x: number, y: number, r: number, rot: number): string {
  const at = (q: number, dx = 0, dy = 0): string =>
    `${pl(Array.from({ length: 6 }, (_, i): Pt => [x + dx + q * Math.cos(rot + (i * TAU) / 6), y + dy + q * Math.sin(rot + (i * TAU) / 6)]))}Z`;
  return (
    P('pl', at(r), FLAT) +
    P('fa', at(r), ' opacity=".5"') +
    P('pl', at(r * 0.56, -r * 0.12, -r * 0.16), `${FLAT} opacity=".6"`) +
    P('t', at(r), ' style="stroke:var(--svn)" opacity=".8"')
  );
}
/** でこぼこした銀の塊 */
function silver(x: number, y: number, r: number, seed: number): string {
  const edge = Array.from({ length: 36 }, (_, i): Pt => {
    const a = (i * TAU) / 36,
      q = r * (0.84 + 0.1 * Math.sin(5 * a + seed * 3) + 0.08 * Math.sin(8 * a + seed * 11));
    return [x + q * Math.cos(a), y + q * Math.sin(a)];
  });
  return P('pd', `${pl(edge)}Z`, ' style="stroke:var(--svn);stroke-width:1"');
}

/** コマの左上と高さ。横は高さの 1.5 倍 */
const X = 14.4,
  Y = 9.5,
  H = 27.5,
  W = H * 1.5;
/** 景色（空・山・地面・壁・屋根・戸）の明るさと形。横と縦を 0〜1 で表す */
const SCENE: readonly (readonly [number, readonly Pt[]])[] = [
  [
    0.76,
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  ],
  [
    0.34,
    [
      [0, 0.72],
      [0.2, 0.3],
      [0.36, 0.56],
      [0.5, 0.38],
      [0.78, 0.74],
      [0, 0.78],
    ],
  ],
  [
    0.52,
    [
      [0, 0.74],
      [1, 0.74],
      [1, 1],
      [0, 1],
    ],
  ],
  [
    0.95,
    [
      [0.52, 0.52],
      [0.86, 0.52],
      [0.86, 0.88],
      [0.52, 0.88],
    ],
  ],
  [
    0.12,
    [
      [0.46, 0.54],
      [0.69, 0.28],
      [0.92, 0.54],
    ],
  ],
  [
    0.12,
    [
      [0.63, 0.62],
      [0.75, 0.62],
      [0.75, 0.88],
      [0.63, 0.88],
    ],
  ],
];
/** 太陽の中心と半径 */
const SUN = [r1(X + 0.84 * W), r1(Y + 0.17 * H + 0.6), r1(0.085 * W)] as const;
/** ネガの像。k は現像の進み具合 */
const negative = (k: number): string =>
  SCENE.map(([light, p]) => {
    const d = `${pl(p.map(([u, v]): Pt => [X + u * W, Y + v * H]))}Z`;
    return P('pl', d, FLAT) + shade(d, light * k * 0.96);
  }).join('') +
  ['pl', 'pd']
    .map(
      (c) =>
        `<circle class="${c}" cx="${SUN[0]}" cy="${SUN[1]}" r="${SUN[2]}"${FLAT} opacity="${c === 'pl' ? 1 : (k * 0.96).toFixed(2)}"/>`,
    )
    .join('');

const STRIP = 'M2 2H68V44.5H2Z',
  /** 左右の隣のコマ */
  SIDES = 'M2 9.5H8V37H2ZM62 9.5H68V37H62Z',
  HOLES = [5, 41].map((y) => [6, 16.5, 27, 37.5, 48, 58.5].map((x) => `M${x} ${y - 1.8}h5v3.6h-5Z`).join('')).join(''),
  /** 太陽を囲む丸と、窓への引き出し線 */
  LEAD =
    `M${r1(SUN[0] + 5.4)} ${SUN[1]}a5.4 5.4 0 1 0 -10.8 0a5.4 5.4 0 1 0 10.8 0` +
    `M${r1(SUN[0] + 2.4)} ${r1(SUN[1] - 4.8)}L84 5.7M${r1(SUN[0] + 2.4)} ${r1(SUN[1] + 4.8)}L79.5 38.9`,
  LENS = 'M114 24a20.5 20.5 0 1 0 -41 0a20.5 20.5 0 1 0 41 0Z';

export function art(t: number): string {
  /* 止まっている絵は、現像がほぼ済んだ所 */
  const u = mod(t + 3.2, loop),
    dev = ease((u - 0.7) / 2.4),
    fix = ease((u - 3.9) / 0.9),
    show = Math.min(1, u / 0.25, (loop - u) / 0.25);
  const grains = GRAINS.map(([x, y, r, rot, from]) => {
    const k = from ? ease((u - from) / 0.9) : 0;
    let s = k < 1 && fix < 1 ? crystal(x, y, r * (1 - fix), rot) : '';
    if (k > 0) s += silver(x, y, r * 1.15 * (0.25 + 0.75 * k), rot);
    else if (from) s += gbDot('ka', x + r * 0.35, y - r * 0.3, 1.3);
    return s;
  }).join('');
  return (
    P('pl', STRIP, FLAT) +
    shade(STRIP, 0.16) +
    P('c', 'M2 2H68M2 44.5H68') +
    P('fs', HOLES, ' style="stroke-width:1"') +
    P('pl', SIDES, FLAT) +
    shade(SIDES, 0.72 * dev * show) +
    negative(dev * show) +
    P('c t', `M${X} ${Y}H${r1(X + W)}V${Y + H}H${X}Z`) +
    P('kr', LEAD) +
    P('pl', LENS, FLAT) +
    `<g opacity="${show.toFixed(2)}">${grains}</g>` +
    P('kr', LENS)
  );
}
