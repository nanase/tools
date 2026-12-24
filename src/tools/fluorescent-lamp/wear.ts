/** 管の状態（新品から寿命まで）。電極に塗った、電子を出す物質が減るほど点きにくくなる */
export type Wear = 'new' | 'old' | 'failing' | 'cut';
export interface WearLook {
  /** 端の黒ずみの濃さ 0〜1 */
  soot: number;
  /** 新品を 1 とした、点いているときの明るさ */
  light: number;
  /** 左右の電極に残った、電子を出す物質の量 0〜1 */
  left: number;
  right: number;
}
export const WEARS: Record<Wear, WearLook> = {
  new: { soot: 0, light: 1, left: 1, right: 1 },
  old: { soot: 0.68, light: 0.82, left: 0.45, right: 0.5 },
  failing: { soot: 0.95, light: 0.7, left: 0.05, right: 0.3 },
  cut: { soot: 0.8, light: 0, left: 0.12, right: 0.25 },
};
export const WEAR_NAMES: readonly (readonly [Wear, string])[] = [
  ['new', '新品'],
  ['old', '寿命が近い'],
  ['failing', '切れかけ'],
  ['cut', '電極が切れた'],
];
