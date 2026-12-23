/** 部屋の家具と、隣の家。位置は奥の角で、壁に掛ける物は画面の左の端 */
import { f1, f3, type Iso, pa } from '@lib/gfx/iso';

/** 奥の角の位置に置く家具 */
type Piece = (I: Iso, x: number, y: number, z?: number) => string;

export function rug(I: Iso, x: number, y: number, z: number, d: number, w: number): string {
  const layer = (c: string, m: number) => I.top(c, x + m, y + m, x + d - m, y + w - m, z + 0.01);
  return layer('rug', 0) + layer('rug2', 0.09) + layer('rug', 0.15);
}

export const sofa: Piece = (I, x, y, z = 0) =>
  I.top('shf', x, y - 0.02, x + 0.86, y + 1.5, z) +
  I.box('sf', x, y, z + 0.08, x + 0.24, y + 1.46, z + 0.72) +
  I.box('sf', x + 0.24, y, z + 0.08, x + 0.8, y + 0.18, z + 0.5) +
  I.box('sf', x + 0.24, y + 0.2, z + 0.1, x + 0.78, y + 0.72, z + 0.36) +
  I.box('sf', x + 0.24, y + 0.74, z + 0.1, x + 0.78, y + 1.26, z + 0.36) +
  I.box('yl', x + 0.26, y + 0.86, z + 0.36, x + 0.38, y + 1.2, z + 0.66) +
  I.box('sf', x + 0.24, y + 1.28, z + 0.08, x + 0.8, y + 1.46, z + 0.5);

/** 鉢植え。葉は [傾き, 長さ, 色] */
const LEAVES = [
  [-62, 27, 'lf2'],
  [62, 27, 'lf2'],
  [-34, 36, 'lf'],
  [36, 36, 'lf'],
  [-12, 42, 'lf2'],
  [12, 40, 'lf'],
] as const;
export const plant: Piece = (I, x, y, z = 0) => {
  const at = I.pt(x, y, z + 0.28)
    .map(f1)
    .join(' ');
  return (
    I.cone('tc', x, y, 0.09, 0.13, z, z + 0.26) +
    LEAVES.map(
      ([r, l, c]) =>
        `<path class="${c}" transform="translate(${at}) rotate(${r}) scale(${f3(I.s / 52)})" d="M0 2C-7 ${-l * 0.4}-6 ${-l * 0.8} 0 ${-l}C6 ${-l * 0.8} 7 ${-l * 0.4} 0 2Z"/>`,
    ).join('')
  );
};

const BOOKS = ['b1', 'b2', 'b3', 'b4', 'b5', 'hd', 'b2', 'b1', 'b4', 'b3', 'hd', 'b5'];
export const shelf: Piece = (I, x, y, z = 0) => {
  /* 段ごとの [棚板の高さ, 冊数, 色と高さのずらし] */
  const rows = [
    [0.38, 11, 0],
    [0.74, 8, 4],
  ] as const;
  const books = rows.flatMap(([v, n, o]) =>
    Array.from({ length: n }, (_, i) => {
      const h = 0.21 + ((i * 7 + o) % 4) * 0.022;
      return `<rect class="${BOOKS[(i + o) % 12]}" x="${f3(0.08 + i * 0.066)}" y="${f3(v - h)}" width=".056" height="${f3(h)}"/>`;
    }),
  );
  return (
    I.top('shf', x, y, x + 0.36, y + 1.02, z) +
    I.box('wd', x, y, z, x + 0.3, y + 1, z + 0.78) +
    `<g transform="${I.mX(x + 0.3, I.dir > 0 ? y : y + 1, z + 0.78)}"><path class="ho" opacity=".55" d="M.05 .06H.95V.38H.05zM.05 .43H.95V.74H.05z"/>${books.join('')}</g>`
  );
};

export const bed: Piece = (I, x, y, z = 0) =>
  I.top('shf', x, y, x + 1.0, y + 1.86, z) +
  I.box('wd', x, y, z + 0.06, x + 0.94, y + 1.8, z + 0.24) +
  I.box('wh2', x + 0.03, y + 0.04, z + 0.24, x + 0.91, y + 1.78, z + 0.38) +
  I.box('qt', x + 0.02, y + 0.02, z + 0.26, x + 0.93, y + 1.24, z + 0.43) +
  I.box('wh2', x + 0.16, y + 1.36, z + 0.38, x + 0.78, y + 1.7, z + 0.48) +
  I.box('wd', x, y + 1.8, z, x + 0.94, y + 1.87, z + 0.66);

/** 工具を載せた作業台 */
export const bench: Piece = (I, x, y, z = 0) =>
  I.top('shf', x, y, x + 0.6, y + 1.2, z) +
  [
    [0, 0],
    [0, 1.08],
    [0.48, 0],
    [0.48, 1.08],
  ]
    .map(([a, b]) => I.box('hs', x + a, y + b, z, x + a + 0.07, y + b + 0.07, z + 0.7))
    .join('') +
  I.box('wd', x, y, z + 0.7, x + 0.56, y + 1.16, z + 0.77) +
  I.box('rd1', x + 0.14, y + 0.2, z + 0.77, x + 0.38, y + 0.62, z + 0.98) +
  I.box('hs', x + 0.24, y + 0.34, z + 0.98, x + 0.29, y + 0.48, z + 1.02) +
  I.box('bl', x + 0.2, y + 0.76, z + 0.77, x + 0.4, y + 0.96, z + 0.9);

/** 窓とカーテン */
export const windowOn = (I: Iso, y: number, z: number): string =>
  `<g transform="${I.mX(0, y, z)}"><rect class="hd" width="1.1" height=".86"/><path class="win" d="M.05 .05H.53V.81H.05zM.57 .05H1.05V.81H.57z"/>` +
  '<path class="hd" opacity=".35" d="M.12 .81L.44 .05H.53L.21 .81zM.64 .81L.96 .05H1.02L.7 .81z"/>' +
  '<path class="cur" d="M-.12-.07H.2Q.2 .5 .1 .93H-.12zM1.22-.07H.9Q.9 .5 1 .93H1.22z"/>' +
  '<path class="cur2" d="M-.06-.07H0V.93H-.06zM.08-.07H.13Q.12 .5 .06 .93H.03zM1.16-.07H1.1V.93H1.16zM1.02-.07H.97Q.98 .5 1.04 .93H1.07z"/>' +
  '<rect class="hs fx" x="-.18" y="-.1" width="1.46" height=".045"/></g>';

export const wallClock = (I: Iso, y: number, z: number): string =>
  `<g transform="${I.mX(0, y, z)}"><circle class="wd fy" r=".2"/><circle class="pf" r=".165"/><path class="ov-ln" d="M0 0V-.12M0 0L.08 .04" stroke="var(--ho)" stroke-width=".022"/></g>`;

/** 分電盤の下の靴箱とマット */
export const hall = (I: Iso, y: number): string =>
  rug(I, 1.35, y + 0.35, 0, 0.75, 1.2) +
  I.top('shf', 0, y + 0.25, 0.46, y + 1.3, 0.005) +
  I.box('wd', 0, y + 0.25, 0, 0.38, y + 1.25, 0.8) +
  `<g transform="${I.mX(0.38, y + 0.25, 0.8)}"><path class="ov-ln" d="M.5 .05V.75" stroke="var(--wd-y)" stroke-width=".02"/><path class="ov-ln" d="M.42 .35v.12M.58 .35v.12" stroke="var(--hd)" stroke-width=".03"/></g>` +
  I.cone('w2', 0.19, y + 0.5, 0.05, 0.07, 0.8, 0.98) +
  `<g transform="translate(${I.pt(0.19, y + 0.5, 0.98)
    .map(f1)
    .join(
      ' ',
    )}) scale(${f3(I.s / 52)})"><path class="lf" d="M0 2C-9-4-9-12-5-17C-1-11 1-5 0 2ZM0 2C8-3 10-10 7-15C2-10-1-4 0 2Z"/><circle class="b1" cx="-1" cy="-15" r="4"/><circle class="b3" cx="5" cy="-11" r="3"/></g>`;

/** 隣の家（切妻の屋根）。h は壁の高さ、r は屋根の高さ */
export function neighbor(I: Iso, x0: number, y0: number, x1: number, y1: number, h: number, r: number): string {
  const { pt } = I,
    mid = (y0 + y1) / 2,
    /* 軒の出 */
    e = 0.35,
    panes = [0.7, 3.2]
      .map(
        (u) =>
          `<rect class="win" x="${u}" y=".75" width="1.4" height="1.1"/><path class="ov-ln" d="M${u + 0.7} .75v1.1M${u} 1.3h1.4" stroke="var(--hd)" stroke-width=".06"/>`,
      )
      .join('');
  return (
    I.top('shg', x0, y0, x1 + 0.5, y1 + 0.4) +
    I.box('w0', x0, y0, 0, x1, y1, h) +
    pa('w0 fx', [pt(x1, y0, h), pt(x1, y1, h), pt(x1, mid, h + r)]) +
    `<g transform="${I.mX(x1, y0, h)}">${panes}</g>` +
    pa('sf ft', [
      pt(x0 - e, y0 - e, h - 0.15),
      pt(x1 + e, y0 - e, h - 0.15),
      pt(x1 + e, mid, h + r),
      pt(x0 - e, mid, h + r),
    ]) +
    pa('sf fy', [
      pt(x0 - e, mid, h + r),
      pt(x1 + e, mid, h + r),
      pt(x1 + e, y1 + e, h - 0.15),
      pt(x0 - e, y1 + e, h - 0.15),
    ])
  );
}
