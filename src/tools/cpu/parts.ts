/**
 * CPU の図の部品: 棚の付いた箱・積み木・電球・盆。「しくみ」の図と命令の早見も同じ部品で描く。SVG の文字列を返す。
 * 机を正面の右上から見下ろす向きで、面の座標がそのまま画面の座標になる。箱は正面・上・右の 3 面を描き、輪郭線は引かず面ごとに明るさを変える。
 * 1 は積み木、0 は空いた棚。両方を描いておき、入れ物の on で切り替える（style.css）
 */
import { dd, f1, type Pt } from '@lib/gfx/iso';
import type { Rect } from './layout';

/** 面の色: 正面・上・右・棚の奥 */
export type Mat = readonly [string, string, string, string];
/* 箱の色は役割で分ける: 命令（青緑）・計算（青紫）・入力と出力（緑）。どれもテーマで変えない */
export const CTL: Mat = ['#3f6b78', '#6593a0', '#2b4c57', '#1b323a'],
  CAL: Mat = ['#5a5f93', '#8489bb', '#40446d', '#282b49'],
  IO: Mat = ['#4d7a5c', '#77a585', '#355841', '#20382a'],
  WOOD: Mat = ['#efe4cb', '#fffaf0', '#b9aa8a', ''],
  CREAM: Mat = ['#e6dfd0', '#f8f4ea', '#a9a18f', ''];

/** 図の中の文字 */
export const T = (x: number, y: number, s: string | number, cls: string, a = 'start', ex = ''): string =>
  `<text class="${cls}" x="${f1(x)}" y="${f1(y)}" text-anchor="${a}"${ex}>${s}</text>`;
export const R = (x: number, y: number, w: number, h: number, fill: string, rx = 0, ex = ''): string =>
  `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}"${rx ? ` rx="${rx}"` : ''} fill="${fill}"${ex}/>`;
export const line = (p: readonly Pt[]): string => `M${p.map((q) => `${f1(q[0])} ${f1(q[1])}`).join('L')}`;
export const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** n 個を等間隔に並べるときの、i 個目の中心からのずれ */
export const lane = (i: number, n: number, pitch: number): number => (i - (n - 1) / 2) * pitch;

const P = (ps: readonly Pt[], c: string): string => `<path d="${dd(ps)}" fill="${c}"/>`;
/** 正面が (x, y, w, h)、奥行きが右へ dx・上へ dy の箱 */
export const box = (x: number, y: number, w: number, h: number, dx: number, dy: number, m: Mat, cls = ''): string =>
  P(
    [
      [x, y],
      [x + dx, y - dy],
      [x + w + dx, y - dy],
      [x + w, y],
    ],
    m[1],
  ) +
  P(
    [
      [x + w, y],
      [x + w + dx, y - dy],
      [x + w + dx, y + h - dy],
      [x + w, y + h],
    ],
    m[2],
  ) +
  `<rect${cls ? ` class="${cls}"` : ''} x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="${m[0]}"/>`;
/** 箱の奥行き（右へ・上へ） */
export const DX = 11,
  DY = 13;
/** 台に置いた箱。r は上と右の面も入れた広さ */
export const house = ([x, y, w, h]: Rect, m: Mat): string => box(x, y + DY, w - DX, h - DY, DX, DY, m, 'cp-bx');
/** 箱が台に落とす影。光る線に重ならないよう、溝より先に描く */
export const shade = ([x, y, w, h]: Rect): string => {
  const b = y + h,
    x1 = x + w - DX;
  return `<path class="cpu-shade" d="${dd([
    [x + 4, b],
    [x1, b],
    [x + w, b - DY],
    [x + w + 9, b - DY + 5],
    [x1 + 8, b + 6],
    [x + 12, b + 6],
  ])}"/>`;
};
/** 棚の 1 ます。奥の面・左の内側・下の内側 */
export const niche = (x: number, y: number, w: number, h: number, m: Mat): string => {
  const x0 = x - w / 2,
    y0 = y - h / 2,
    a = Math.min(3.4, w * 0.17);
  return (
    R(x0, y0, w, h, m[3]) +
    P(
      [
        [x0, y0 + h],
        [x0 + a, y0 + h - a],
        [x0 + w, y0 + h - a],
        [x0 + w, y0 + h],
      ],
      m[2],
    )
  );
};
/** 棚の中身。0 は空いた棚の奥の 0、1 は棚から少し出た積み木と正面の 1。w と h は棚の広さ */
export const cell = (x: number, y: number, w: number, h: number, cls: string, txt = true): string => {
  const d = Math.min(4, w * 0.18);
  return (
    (txt
      ? `<text class="cpu-d0 ${cls}" x="${f1(x + 0.6)}" y="${f1(y - 0.8)}" dy=".36em" text-anchor="middle">0</text>`
      : '') +
    `<g class="cpu-cube">${box(x - w / 2 - 0.4, y - h / 2 + d, w - d - 0.6, h - d, d, d, WOOD)}${txt ? `<text class="cpu-d1 ${cls}" x="${f1(x - d / 2 - 0.6)}" y="${f1(y + d / 2)}" dy=".36em" text-anchor="middle">1</text>` : ''}</g>`
  );
};
/** 電球: 正面に付いた丸いガラス。id はにじみの塗り（halo）、ex は入れ物に付ける属性 */
export const bulb = (x: number, y: number, r: number, id: string, ex = '', on = false): string =>
  `<g class="cp-lamp${on ? ' on' : ''}"${ex}><circle class="cpu-halo" cx="${f1(x)}" cy="${y}" r="${f1(r * 2.4)}" fill="url(#${id})"/><circle cx="${f1(x + 2)}" cy="${f1(y + 3)}" r="${f1(r + 1)}" fill="#000" opacity=".25"/><circle class="cpu-rim" cx="${f1(x)}" cy="${y}" r="${r}"/><circle class="cpu-glass" cx="${f1(x - r * 0.1)}" cy="${f1(y - r * 0.12)}" r="${f1(r * 0.84)}"/><ellipse class="cpu-shine" cx="${f1(x - r * 0.32)}" cy="${f1(y - r * 0.4)}" rx="${f1(r * 0.26)}" ry="${f1(r * 0.18)}"/></g>`;
/** 数のラベル */
export const num = (x: number, y: number, k: string, w = 32): string =>
  box(x, y, w - 3, 20, 3, 3, CREAM) + T(x + (w - 3) / 2, y + 15.5, '0', 'cp-dv', 'middle', ` data-v="${k}"`);

/**
 * 値を運ぶ盆。積み木 4 個分の幅で、正面に 10 進の値を書く。
 * on（"0111" など）を渡すと、その並びで止めた盆にする。しくみの図は小さいので、ビットの数字は出さない
 */
export const tray = (t: string, on?: string): string => {
  const p = 19,
    w = 4 * p + 6,
    l = -w / 2,
    r = w / 2;
  return (
    `<path d="M${l + 6} 28H${r + 12}V18H${r}Z" fill="#000" opacity=".25"/>` +
    /* 奥の板。0 の所に見える */
    R(l + 2, -14, w, 24, '#5c2a10') +
    P(
      [
        [r, 8],
        [r + 6, 1],
        [r + 6, 19],
        [r, 26],
      ],
      '#b4551c',
    ) +
    range(4)
      .map((i) => {
        const x = lane(i, 4, p) + 1;
        return `<g class="${on ? (on[i] === '1' ? 'on' : '') : 'cpu-tb'}">${on ? '' : `<text class="cpu-d0" x="${x}" y="3" text-anchor="middle">0</text>`}<g class="cpu-cube">${box(x - 9, -14, 15.4, 23, 3, 3, WOOD)}${on ? '' : `<text class="cpu-d1" x="${x - 1.3}" y="3.6" text-anchor="middle">1</text>`}</g></g>`;
      })
      .join('') +
    R(l, 8, w, 18, '#ef8038') +
    `<text class="cp-tgd" y="22.6" text-anchor="middle">${t}</text>`
  );
};

/** 電球のにじみの塗り */
export const halo = (id: string): string =>
  `<radialGradient id="${id}"><stop offset="0" stop-color="#ff9a48" stop-opacity=".75"/><stop offset=".5" stop-color="#ff8a3c" stop-opacity=".3"/><stop offset="1" stop-color="#ff8a3c" stop-opacity="0"/></radialGradient>`;
