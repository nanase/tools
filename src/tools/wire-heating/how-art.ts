/**
 * 「しくみ」の図のうち、電線・端子・基板の手前を切って大きく見せる 7 段（ビルド時に SVG にする）。
 * 温度と電流密度の色は、上の図と同じ計算（paint.ts の heat・bench.ts の jcol）から取る
 */
import { jcol, MATS, METAL } from './bench';
import { HEAT, heat } from './paint';
import { roundJ, skinDepth } from './wire';

type P = readonly [number, number];
const f = (v: number) => String(Math.round(v * 10) / 10);
const f3 = (v: number) => String(Math.round(v * 1e3) / 1e3);
const svg = (inner: string) => `<svg class="wh-art" viewBox="0 0 150 84" aria-hidden="true">${inner}</svg>`;
const poly = (ps: readonly P[], fill: string, a = '') =>
  `<path d="M${ps.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}Z" fill="${fill}"${a && ` ${a}`}/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, a = '') =>
  `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${a && ` ${a}`}/>`;
const circ = (x: number, y: number, r: number, fill: string, a = '') =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}"${a && ` ${a}`}/>`;
const text = (x: number, y: number, t: string, c = '') => `<text x="${x}" y="${y}"${c && ` class="${c}"`}>${t}</text>`;
const on = (cls: string, inner: string, style = '') => `<g class="${cls}"${style && ` style="${style}"`}>${inner}</g>`;
/** 太い矢印（先が (x1, y1)） */
const arrow = (x0: number, y0: number, x1: number, y1: number, col: string, w = 2, s = 5) => {
  const l = Math.hypot(x1 - x0, y1 - y0),
    ux = (x1 - x0) / l,
    uy = (y1 - y0) / l,
    bx = x1 - ux * s,
    by = y1 - uy * s;
  return `<path d="M${f(x0)} ${f(y0)}L${f(bx + ux)} ${f(by + uy)}" stroke="${col}" stroke-width="${w}" fill="none"/>${poly(
    [
      [x1, y1],
      [bx - uy * s * 0.62, by + ux * s * 0.62],
      [bx + uy * s * 0.62, by - ux * s * 0.62],
    ],
    col,
  )}`;
};
/** 昇る空気のゆらいだ矢印。先が (x, y0 − h) */
const waft = (x: number, y0: number, h: number, col: string, w = 2) => {
  const q = (h - 5) / 2;
  return `<path d="M${f(x)} ${f(y0)}c-5 ${f(-q * 0.4)} 5 ${f(-q * 0.6)} 0 ${f(-q)}s5 ${f(-q * 0.6)} 0 ${f(-q)}" stroke="${col}" stroke-width="${w}" fill="none"/>${poly(
    [
      [x, y0 - h],
      [x - 3.2, y0 - h + 5.6],
      [x + 3.2, y0 - h + 5.6],
    ],
    col,
  )}`;
};
/** 温度の色。紫・赤・橙・黄・淡い黄 */
const HOT = HEAT.slice(1).map(([u]) => heat(u));
const AIR = 'var(--ch2)',
  RAD = 'var(--ch1)';
const lin = (id: string, x0: number, x1: number, cs: readonly (readonly [number, string])[]) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x0}" y1="0" x2="${x1}" y2="0">${cs.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const box = (m: keyof typeof MATS, x0: number, y0: number, x1: number, y1: number, dx: number, dy: number) =>
  poly(
    [
      [x0, y0],
      [x0 + dx, y0 - dy],
      [x1 + dx, y0 - dy],
      [x1, y0],
    ],
    MATS[m][0],
  ) +
  poly(
    [
      [x1, y0],
      [x1 + dx, y0 - dy],
      [x1 + dx, y1 - dy],
      [x1, y1],
    ],
    MATS[m][2],
  ) +
  rect(x0, y0, x1 - x0, y1 - y0, MATS[m][1]);

/** こちらを向いた切り口と、奥へ延びる線 */
const cut = (id: string, x: number, y: number, r: number, L: number, face: string) => {
  const ux = 0.9,
    uy = -0.436,
    s = (v0: number, v1: number, c: string, l = L + r) =>
      poly(
        [
          [x - uy * r * v0, y + ux * r * v0],
          [x + ux * l - uy * r * v0, y + uy * l + ux * r * v0],
          [x + ux * l - uy * r * v1, y + uy * l + ux * r * v1],
          [x - uy * r * v1, y + ux * r * v1],
        ],
        c,
      );
  const [h, m, d] = METAL.cu;
  return `<clipPath id="${id}">${circ(x + ux * L, y + uy * L, r, m)}${s(-1, 1, m, L)}</clipPath><g clip-path="url(#${id})">${s(-1, 1, m)}${s(-0.8, -0.45, h)}${s(0.4, 1, d)}</g>${face}`;
};
/** 直径 1 mm の銅線に 200 kHz を流したときの、断面の電流密度 */
const SKIN_A = 0.5e-3,
  SKIN_D = skinDepth(1.68e-8, 200e3);
const skin = () => {
  const r = 17,
    face = (x: number, fill: string, a = '') => circ(x, 46, r, fill, `stroke="${METAL.cu[0]}" stroke-width="1.2"${a}`),
    stops = Array.from({ length: 11 }, (_, k) => {
      const u = k / 10;
      return `<stop offset="${u}" stop-color="${jcol(roundJ(SKIN_A, SKIN_D, u * SKIN_A))}"/>`;
    }).join('');
  return `<defs><radialGradient id="wh-b3">${stops}</radialGradient></defs>${cut('wh-b3-1', 27, 46, r, 34, face(27, jcol(1)))}${cut(
    'wh-b3-2',
    97,
    46,
    r,
    34,
    face(97, jcol(1)) + face(97, 'url(#wh-b3)', ' class="wh-k-fade"'),
  )}${text(27, 78, '直流')}${text(97, 78, '交流')}`;
};
const rays = (cx: number, cy: number, r0: number, r1: number, as: readonly number[], col = RAD) =>
  as
    .map((a) => {
      const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
      return arrow(cx + c * r0, cy - s * r0, cx + c * r1, cy - s * r1, col, 1.8, 4.6);
    })
    .join('');
const spark = (x: number, y: number, k = 1) =>
  `<path class="wh-k-spark" fill="var(--warn)" d="M${x} ${f(y - 8 * k)}l${f(2 * k)} ${f(6 * k)} ${f(6 * k)} ${f(2 * k)}-${f(6 * k)} ${f(2 * k)}-${f(2 * k)} ${f(6 * k)}-${f(2 * k)}-${f(6 * k)}-${f(6 * k)}-${f(2 * k)} ${f(6 * k)}-${f(2 * k)}z"/>`;

/** 横たわる太い線の、奥の内側（切り口の中）と上下の縁 */
const tubeIn = (y0: number, y1: number, inner: string) => {
  const [h, m, d] = METAL.cu;
  return (
    rect(6, y0, 138, y1 - y0, m) +
    rect(6, y0 + 1.4, 138, 3, h) +
    rect(6, y1 - 5, 138, 5, d) +
    rect(16, y0 + 7, 118, y1 - y0 - 14, '#3a2418') +
    inner
  );
};
/** 基板の上の面 */
const TOP: readonly P[] = [
  [6, 40],
  [18, 28],
  [146, 28],
  [134, 40],
];
export const ART = {
  joule: svg(
    (() => {
      const ion: string[] = [],
        el: string[] = [];
      for (let k = 0; k < 6; k++)
        for (let j = 0; j < 2; j++) {
          const x = 27 + k * 19.4,
            y = 35.5 + j * 17;
          ion.push(
            `<g class="wh-k-shake">${circ(x, y, 5.6, METAL.cu[2])}${circ(x - 0.7, y - 0.8, 4.7, HOT[2])}${circ(x - 1.8, y - 2, 1.6, HOT[3])}</g>`,
          );
        }
      for (const [x, y] of [
        [38, 44],
        [58, 33],
        [66, 54],
        [84, 43],
        [106, 33],
        [114, 52],
      ])
        el.push(circ(x, y, 2.5, '#5fd0e8') + rect(x + 3.4, y - 0.7, 8, 1.4, '#5fd0e8', 'opacity=".45"'));
      return (
        `<g class="wh-k-rise wh-k-l" stroke="${HOT[2]}" stroke-width="2.4" fill="none"><path d="M43 15l7-6 7 6M68 15l7-6 7 6M93 15l7-6 7 6"/></g>` +
        tubeIn(20, 68, ion.join('') + on('wh-k-elec', el.join(''))) +
        arrow(8, 76, 34, 76, 'var(--ink)', 2.2, 6) +
        text(124, 80, 'I² R')
      );
    })(),
  ),
  skin: svg(skin()),
  conv: svg(
    `<defs><linearGradient id="wh-b4p" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stop-color="${HOT[2]}"/><stop offset=".45" stop-color="${HOT[1]}" stop-opacity=".75"/><stop offset="1" stop-color="${HOT[0]}" stop-opacity="0"/></linearGradient></defs><g class="wh-k-rise"><path d="M62 60C68 44 60 24 52 4H98C90 24 82 44 88 60Z" fill="url(#wh-b4p)"/></g>${circ(75, 62, 14, METAL.cu[2])}${circ(75, 62, 12.2, HOT[3])}${on('wh-k-rise', waft(75, 45, 36, 'var(--ink)', 2.4))}<g class="wh-k-outr">${arrow(22, 68, 48, 65, AIR, 2.2, 6)}</g><g class="wh-k-outl">${arrow(128, 68, 102, 65, AIR, 2.2, 6)}</g>`,
  ),
  rad: svg(
    `${on('wh-k-ray', rays(75, 42, 18, 37, [0, 45, 90, 135, 180, 225, 270, 315]))}${circ(75, 42, 14, METAL.cu[2])}${circ(75, 42, 12.2, HOT[3], 'class="wh-k-heat"')}`,
  ),
  cond: svg(
    `<defs>${lin('wh-b6', 40, 146, [
      [0, HOT[0]],
      [0.18, HOT[1]],
      [0.42, HOT[2]],
      [0.7, HOT[3]],
      [1, HOT[4]],
    ])}</defs>${box('metal', 6, 18, 44, 76, 7, 7)}${rect(18, 30, 26, 30, MATS.metal[2])}${rect(18, 33, 128, 24, 'url(#wh-b6)')}${rect(18, 30, 26, 3, '#4b5358')}${rect(18, 57, 26, 3, '#4b5358')}${box('brass', 22, 8, 36, 30, 4, 4)}<g class="wh-k-outl">${[128, 86].map((x) => arrow(x + 1.5, 45, x - 37.5, 45, '#1b2124', 6, 9.5) + arrow(x, 45, x - 35.5, 45, '#f1f3f1', 2.8, 6.5)).join('')}</g>`,
  ),
  board: svg(
    (() => {
      /* 手前の面の上の縁と上の面で、銅箔の中心からの距離が同じ所を同じ温度にする。
         u は縁の端までの距離を 1 とした位置。上の面の等温線は奥行きの向き（右上 45°）に沿う */
      const at: readonly (readonly [number, string])[] = [
          [0, HOT[4]],
          [0.35, HOT[3]],
          [0.65, HOT[2]],
          [1, HOT[1]],
        ],
        st = (o: number, c: string) => `<stop offset="${f3(o)}" stop-color="${c}"/>`,
        /** 手前の面の円の半径。縁の端より先も、下の角まで冷めていく */
        k = 1.25,
        top = [...at.map(([u, c]) => st(0.5 - u / 2, c)).reverse(), ...at.slice(1).map(([u, c]) => st(0.5 + u / 2, c))],
        front = [...at.map(([u, c]) => st(u / k, c)), st(1, HOT[0])];
      return `<defs><linearGradient id="wh-b8t" gradientUnits="userSpaceOnUse" x1="6" y1="40" x2="70" y2="104">${top.join('')}</linearGradient><radialGradient id="wh-b8" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(70 40) scale(${64 * k} 30)">${front.join('')}</radialGradient></defs>${on('wh-k-aft wh-k-late2', [30, 118].map((x) => waft(x, 27, 23, AIR, 2.2)).join('') + [34, 71, 108].map((x) => arrow(x, 62, x, 80, AIR, 2.2, 5.6)).join(''))}${
        poly(TOP, HOT[0]) +
        poly(TOP, 'url(#wh-b8t)', 'class="wh-k-spread" style="transform-origin:64px 100%"') +
        poly(
          [
            [134, 40],
            [146, 28],
            [146, 47],
            [134, 59],
          ],
          MATS.fr4[2],
        ) +
        rect(6, 40, 128, 19, HOT[0]) +
        rect(6, 40, 128, 19, 'url(#wh-b8)', 'class="wh-k-spread"') +
        poly(
          [
            [50, 35],
            [62, 23],
            [102, 23],
            [90, 35],
          ],
          HOT[4],
        ) +
        poly(
          [
            [90, 35],
            [102, 23],
            [102, 28],
            [90, 40],
          ],
          METAL.cu[2],
        ) +
        rect(50, 35, 40, 5, HOT[4], 'class="wh-k-warm"')
      }`;
    })(),
  ),
  fuse: svg(
    (() => {
      const half = (x0: number, x1: number, e: number) =>
        rect(x0, 28, x1 - x0, 24, 'url(#wh-b9)') +
        `<path d="M${e} 28c${e < 75 ? '9 0 13 6 12 14s-6 13-12 10' : '-9 0-13 6-12 14s6 13 12 10'}Z" fill="${HOT[4]}" stroke="${HOT[2]}" stroke-width="1.2"/>`;
      return `<defs>${lin('wh-b9', 4, 146, [
        [0, HOT[0]],
        [0.1, HOT[1]],
        [0.2, HOT[2]],
        [0.28, HOT[3]],
        [0.33, HOT[4]],
        [0.67, HOT[4]],
        [0.72, HOT[3]],
        [0.8, HOT[2]],
        [0.9, HOT[1]],
        [1, HOT[0]],
      ])}</defs>${on('wh-k-glow', on('wh-k-cutl', half(4, 50, 50)) + on('wh-k-cutr', half(100, 146, 100)))}<g class="wh-k-spark">${circ(70, 64, 3, HOT[3])}${circ(80, 70, 2, HOT[2])}</g>${spark(75, 24, 1.2)}${text(116, 72, '融点', 'wh-k-melt')}`;
    })(),
  ),
};
