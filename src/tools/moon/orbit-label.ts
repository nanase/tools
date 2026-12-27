/** 軌道の図（300 × 300）の、近地点・遠地点の文字の置き場所 */

interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}
export interface OrbitLabel extends Box {
  x: number;
  y: number;
  anchor: 'start' | 'end';
}

/** 文字の大きさ [px]。moon.astro の .ts と同じ */
const FS = 10.5;
/** 図の端に残す余白 [px] */
const EDGE = 2;
/** 隣の文字とつながって読めないように空ける横の間隔 [px] */
const GAP = 6;
/** 図にいつもある文字と矢印: 新月・上弦・満月・下弦・太陽へ・太陽への矢印 */
export const FIXED: readonly Box[] = [
  { l: 247, r: 268, t: 134, b: 147 },
  { l: 156, r: 177, t: 24, b: 37 },
  { l: 34, r: 55, t: 134, b: 147 },
  { l: 156, r: 177, t: 266, b: 279 },
  { l: 267, r: 299, t: 162, b: 175 },
  { l: 276, r: 296, t: 145, b: 155 },
];

/** 文字の幅の見積もり [px]。漢字は全角、数字・「/」・空白は 0.6 字ぶん */
const widthOf = (s: string) => [...s].reduce((w, c) => w + (c > '\u00ff' ? FS : FS * 0.6), 0);
const hit = (a: Box, b: Box) => a.l < b.r + GAP && b.l < a.r + GAP && a.t < b.b && b.t < a.b;

/**
 * 点 (px, py) に添える文字の位置。まず軌道の外側に置き、図からはみ出すか、ほかの文字と重なるなら内側や上下に移す
 * @param used 先に置いた文字
 */
export function placeOrbitLabel(px: number, py: number, text: string, used: readonly Box[]): OrbitLabel {
  const w = widthOf(text);
  const out = px > 150 ? 1 : -1,
    dy = py > 150 ? 14 : -4,
    dy2 = py > 150 ? -4 : 14;
  const at = (side: number, d: number): OrbitLabel => {
    const x = px + side * 6,
      y = py + d;
    return {
      x,
      y,
      anchor: side > 0 ? 'start' : 'end',
      l: side > 0 ? x : x - w,
      r: side > 0 ? x + w : x,
      t: y - 10,
      b: y + 3,
    };
  };
  const spots = [at(out, dy), at(-out, dy), at(-out, dy2), at(out, dy2), ...[-14, 24, -24, 34].map((d) => at(-out, d))];
  const ok = (b: Box) =>
    b.l >= EDGE && b.r <= 300 - EDGE && b.t >= EDGE && b.b <= 300 - EDGE && ![...FIXED, ...used].some((u) => hit(b, u));
  return spots.find(ok) ?? at(-out, dy);
}
