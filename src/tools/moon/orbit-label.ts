/** 軌道の図（300 × 300）の文字の置き場所。どの文字も、軌道の上を動く月の丸に触れない所に置く */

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
/** 月の丸の半径 [px] */
const MOON_R = 9;

/** 文字の幅の見積もり [px]。漢字は全角、数字・「/」・空白は 0.6 字ぶん */
const widthOf = (s: string) => [...s].reduce((w, c) => w + (c > '\u00ff' ? FS : FS * 0.6), 0);
/** 左の端か右の端が x、ベースラインが y の文字 */
const textAt = (x: number, y: number, anchor: 'start' | 'end', w: number): OrbitLabel => ({
  x,
  y,
  anchor,
  l: anchor === 'start' ? x : x - w,
  r: anchor === 'start' ? x + w : x,
  t: y - 10,
  b: y + 3,
});
/**
 * 月の位相の名前。月の丸は中心から 93〜125 px の輪の中を動くので、新月と満月は輪の内側、上弦と下弦は外側に置く。
 * 新月と満月は横の軸の上に置き、地球と月を結ぶ線が文字にかかる間だけ下に移す
 */
export function phaseLabels(mx: number, my: number): (OrbitLabel & { text: string })[] {
  const y = my > 110 && my < 150 ? 162 : 144;
  return [
    { text: '新月', ...textAt(238, mx > 150 ? y : 144, 'end', 21) },
    { text: '上弦', ...textAt(156, 20, 'start', 21) },
    { text: '満月', ...textAt(62, mx < 150 ? y : 144, 'start', 21) },
    { text: '下弦', ...textAt(156, 288, 'start', 21) },
  ];
}
/** 太陽への矢印 */
const ARROW: Box = { l: 276, r: 296, t: 145, b: 155 };
/** 「太陽へ」。矢印の下に置き、月が下から近づく間だけ上に移す */
export const sunLabel = (mx: number, my: number): OrbitLabel =>
  textAt(298.5, mx > 225 && my > 150 ? 137 : 172, 'end', 31.5);
/** 月の丸 */
export const moonBox = (mx: number, my: number): Box => ({
  l: mx - MOON_R,
  r: mx + MOON_R,
  t: my - MOON_R - 1,
  b: my + MOON_R + 1,
});
/** 図にいつもある文字と矢印 */
export const fixedBoxes = (mx: number, my: number): Box[] => [...phaseLabels(mx, my), sunLabel(mx, my), ARROW];

/** 横の軸 (y = 150) の線が文字にかかるベースラインなら、軸のすぐ上か下にずらす */
const offAxis = (y: number) => (y > 147 && y < 154 ? 147 : y >= 154 && y < 161 ? 161 : y);
const inside = (b: Box) => b.l >= EDGE && b.r <= 300 - EDGE && b.t >= EDGE && b.b <= 300 - EDGE;
const hit = (a: Box, b: Box) => a.l < b.r + GAP && b.l < a.r + GAP && a.t < b.b && b.t < a.b;

/**
 * 点 (px, py) に添える文字の位置。まず軌道の外側に置き、図からはみ出すか、ほかの文字と重なるなら内側や上下に移す
 * @param used 先に置いた文字と、月の丸とその名前
 */
export function placeOrbitLabel(px: number, py: number, text: string, used: readonly Box[]): OrbitLabel {
  const w = widthOf(text);
  const out = px > 150 ? 1 : -1,
    dy = py > 150 ? 14 : -4,
    dy2 = py > 150 ? -4 : 14;
  const at = (side: number, d: number): OrbitLabel =>
    textAt(px + side * 6, offAxis(py + d), side > 0 ? 'start' : 'end', w);
  const spots = [
    at(out, dy),
    at(-out, dy),
    at(-out, dy2),
    at(out, dy2),
    ...[-14, 24, -24, 34, -34, 44, -44, 54].flatMap((d) => [at(-out, d), at(out, d)]),
  ];
  return spots.find((b) => inside(b) && !used.some((u) => hit(b, u))) ?? at(-out, dy);
}

/** 月の丸に添える「月」の位置。右上から順に、ほかの文字と重ならない所を選ぶ */
export function placeMoonName(mx: number, my: number, used: readonly Box[]): OrbitLabel {
  const spots = [-4, 12].flatMap((d) => [textAt(mx + 13, my + d, 'start', 11), textAt(mx - 13, my + d, 'end', 11)]);
  return spots.find((b) => inside(b) && !used.some((u) => hit(b, u))) ?? spots[0];
}
