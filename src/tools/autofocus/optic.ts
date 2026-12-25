/**
 * 薄いレンズ 1 枚のカメラ。長さは mm、被写体の距離だけ m。
 * s はレンズから撮像素子まで、v は像のできる位置まで、ピントのずれは v − s（正なら像は撮像素子の後ろにできる）。
 * レンズの円を左右の半円に分けると、それぞれを通った光の像は半円の重心を通る光の位置にできるので、
 * 2 つの像の間隔は「重心の間隔 × ピントのずれ ÷ v」になる
 */

/** 焦点距離 */
export const F = 85;
/** 撮像素子の大きさ */
export const SENSOR = { w: 36, h: 24 } as const;
/** 左右の半円の重心の間隔 ÷ レンズの円の直径。半径 r の半円の重心は中心から 4r/3π */
export const HALF = 4 / (3 * Math.PI);
/** ピントが合ったとみなすぼけの径 */
export const COC = 0.03;
/** いちばん近い撮影距離 [m] */
export const NEAR = 0.9;

/** 距離 u [m] の物の像ができる位置 */
export const imageAt = (u: number): number => (u === Infinity ? F : (F * u * 1000) / (u * 1000 - F));
/** レンズの位置 s でピントの合う距離 [m] */
export const focusDist = (s: number): number => (s <= F + 1e-6 ? Infinity : (F * s) / (s - F) / 1000);
/** レンズの動く範囲 */
export const S_MIN = F;
export const S_MAX = imageAt(NEAR);

/** 光の通る円の直径 */
export const pupil = (N: number): number => F / N;
/** ぼけの径（符号はピントのずれと同じ） */
export const blurOf = (u: number, s: number, N: number): number => (pupil(N) * (imageAt(u) - s)) / imageAt(u);
/** 左右の光が作る 2 つの像の間隔 */
export const shiftOf = (u: number, s: number, N: number): number => HALF * blurOf(u, s, N);
/** 2 つの像の間隔 d から、レンズを動かす量。d = b·Δ ÷ (s + Δ) を Δ について解く */
export const moveOf = (d: number, s: number, N: number): number => (d * s) / (HALF * pupil(N) - d);
/** ピントが合ったとみなすレンズの位置の幅（片側） */
export const depth = (s: number, N: number): number => (COC * s) / pupil(N);
