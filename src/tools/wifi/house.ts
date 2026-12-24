/** 図の舞台。コンクリートの壁で仕切ったマンションの 1 戸と、隣の家。長さの単位は m */
import type { Iso } from '@lib/gfx/iso';
import { apArt, plant } from './art';
import type { Pos, Wall } from './radio';

/** 壁 1 枚での弱まり [dB]。コンクリートの壁の値の範囲から選んだ（SOURCES.md） */
const DB = 15;
export const WALLS: Wall[] = [
  { x0: 0, y0: -0.5, x1: 0, y1: 14.5, db: DB },
  { x0: 0, y0: 4.6, x1: 8, y1: 4.6, db: DB },
  { x0: 0, y0: 9.2, x1: 8, y1: 9.2, db: DB },
  { x0: 4.2, y0: 9.2, x1: 4.2, y1: 14, db: DB },
];
/** 親機と、隣の家の親機・端末 */
export const AP: Pos = { x: 1.3, y: 6.9 };
export const NB_AP: Pos = { x: -3.2, y: 5.9 };
export const NB: Pos = { x: -3.7, y: 9.5 };
/** 図の大きさ [px] */
export const W = 1120,
  H = 640;
/** 電波を描く範囲（自分の家と隣の家の床） */
export const FLOOR: Pos[] = [
  { x: 0, y: 0 },
  { x: 8, y: 0 },
  { x: 8, y: 14 },
  { x: 0, y: 14 },
  { x: 0, y: 10.2 },
  { x: -4.3, y: 10.2 },
  { x: -4.3, y: 3.6 },
  { x: 0, y: 3.6 },
];
/** 端末を置ける所 */
export const BOX = { x0: 0.75, x1: 7.35, y0: 0.75, y1: 13.35 };
/** はじめの置き場所（端末の種類の順） */
export const HOME: readonly Pos[] = [
  { x: 3.2, y: 7.9 },
  { x: 5.7, y: 5.45 },
  { x: 2.6, y: 10.7 },
  { x: 2.6, y: 3.7 },
  { x: 6.6, y: 8.3 },
  { x: 5.3, y: 2.9 },
];
/** 床（電波の輪はこの上に描く）と、その上に立つ壁・家具。next は、隣の家に置く物の絵 */
export function room(I: Iso, next: string): [floor: string, upper: string] {
  const h = 1.15,
    t = 0.09,
    wall = (x0: number, y0: number, x1: number, y1: number, m = 'wa'): string =>
      I.top('shg', x0, y0, x1 + 0.35, y1 + 0.35) + I.box(m, x0 - t, y0 - t, 0, x1 + t, y1 + t, h);
  let planks = '';
  for (let x = 0.8; x < 8; x += 0.8)
    planks += I.path([
      [x, 0, 0],
      [x, 14, 0],
    ]);
  const rug = (m: string, x0: number, y0: number, x1: number, y1: number): string => I.top(m, x0, y0, x1, y1, 0.005);
  const door = (y: number, x: number): string =>
    `<g transform="${I.mY(x, y + t, h)}"><path d="M0 .1H.95V${h}H0z" fill="var(--wd-x)"/><circle cx=".14" cy=".66" r=".05" fill="var(--wa-t)"/></g>`;
  const back =
    I.box('wh', -4.3, 3.6, -0.18, 0, 10.2, 0) +
    I.top('fb ft', -4.3, 3.6, 0, 10.2, 0) +
    I.box('wh', -0.1, -0.1, -0.24, 8.1, 14.1, 0) +
    I.top('fo ft', 0, 0, 8, 14, 0) +
    `<path d="${planks}" fill="none" stroke="var(--fo-x)" stroke-width="1" opacity=".5"/>` +
    rug('cl ft', 3.2, 5.3, 7.2, 8.6) +
    rug('fb ft', 0.09, 0.09, 8, 4.5) +
    rug('fb ft', 4.29, 9.29, 8, 14);
  const bed =
    I.box('wd', 0.35, 0.4, 0, 2.7, 2, 0.3) +
    I.box('wh2', 0.4, 0.45, 0.3, 2.65, 1.95, 0.48) +
    I.box('cl', 1.15, 0.42, 0.34, 2.68, 1.98, 0.54) +
    I.box('wh2', 0.45, 0.75, 0.48, 0.95, 1.65, 0.62);
  const shelf = I.box('wd', AP.x - 0.4, AP.y - 0.75, 0, AP.x + 0.4, AP.y + 0.75, 0.62);
  const sofa = I.box('gn', 7.15, 5.2, 0, 7.85, 6.7, 0.32) + I.box('gn', 7.62, 5.2, 0.32, 7.85, 6.7, 0.6);
  const desk = I.box('wd', 0.3, 12.1, 0, 1.15, 13.6, 0.6) + I.box('cl', 0.5, 9.6, 0, 1.0, 10.5, 0.9);
  const tub = I.box('wh2', 4.55, 9.6, 0, 5.5, 11.4, 0.5) + I.top('cl ft', 4.68, 9.73, 5.37, 11.27, 0.501);
  /* 奥から手前へ */
  return [
    back,
    I.box('wb', -4.3 - t, 3.6, 0, -4.3 + t, 10.2, h) +
      I.box('wb', -4.3, 3.6 - t, 0, 0, 3.6 + t, h) +
      next +
      wall(0, 0, 0, 14, 'wb') +
      wall(0, 0, 8, 0) +
      bed +
      plant(I, 0.6, 4.05, 0.9) +
      wall(0, 4.6, 8, 4.6) +
      door(4.6, 6.6) +
      shelf +
      apArt(I, AP.x, AP.y, 0.62, 1.15, 'wi-ap') +
      sofa +
      wall(0, 9.2, 8, 9.2) +
      door(9.2, 3.6) +
      door(9.2, 7.4) +
      desk +
      wall(4.2, 9.2, 4.2, 14) +
      tub,
  ];
}
