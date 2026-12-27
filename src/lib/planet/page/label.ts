/** 惑星の映像に重ねる衛星の名前の置き場所。映像の端で切れないように、内側へずらす */
import { clampLoWins } from '../../num/clamp';

/** 映像の端から空ける幅 [px] */
const EDGE = 8;
/** planet.css の .pn-sl の、名前と注記の文字の大きさ [px] */
const NAME = 11;
const NOTE = 10;

/** 全角を 1、半角を 0.62 と数えた文字数 */
const units = (s: string): number => [...s].reduce((n, c) => n + (c > '\u00ff' ? 1 : 0.62), 0);

/** 名前と、その下の注記の幅の見積もり [px] */
export const labelWidth = (name: string, note = ''): number => Math.max(units(name) * NAME, units(note) * NOTE);

/** 名前の中心の横の位置 [px]。w は名前の幅、W は映像の幅 */
export const labelX = (px: number, w: number, W: number): number => clampLoWins(px, w / 2 + EDGE, W - w / 2 - EDGE);

/** 名前を丸の上に出すか。up は出したい側。上か下の端で切れるなら反対側に出す。r は丸の半径 [px]、H は映像の高さ */
export function labelUp(up: boolean, py: number, r: number, note: boolean, H: number): boolean {
  const h = (note ? NAME + NOTE : NAME) * 1.2 + 4;
  if (up) return py - r - h >= EDGE;
  return py + r + h > H - EDGE && py - r - h >= EDGE;
}
