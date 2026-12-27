/**
 * タイミングチャート（論理の波形を行ごとに並べた図）の骨組み。リレー回路と論理ゲートのページで共有する。
 * 行の名前（左）・波形・今の値（右）と、行より前に描く罫線・軸の文字は同じ形で、
 * 時間の軸の取り方（実時間か 1 段ずつか）・波形の描き方・行の高さ・足す飾りはページごとに違うので引数で渡す
 */

/** 小数 1 桁へ丸める */
const rd = (v: number): number => Math.round(v * 10) / 10;

/** 左の名前の幅 */
export const CHART_LW = 56;
/** 右の今の値の幅 */
export const CHART_RV = 30;
/** 下の軸の文字の高さ */
const AXIS_H = 18;

/** 幅 w の範囲に描く図の幅 */
export const chartWidth = (w: number): number => Math.max(240, w);

/** 図の寸法 */
export interface ChartBox {
  /** 図の幅 */
  W: number;
  /** 図の高さ（行の部分と下の軸の文字） */
  H: number;
  /** 行の部分の高さ */
  H0: number;
  /** 波形の右端 */
  xe: number;
  /** 行の高さ */
  rh: number;
}

/** 1 行の上下: y0 は行の上、yh は 1 の高さ、yl は 0 の高さ */
export interface RowY {
  y0: number;
  yh: number;
  yl: number;
}

/** タイミングチャートの組み立て方。時間の軸・波形・飾りはページごとに違うので、関数で渡す */
export interface ChartSpec<R extends { k: string }> {
  rows: readonly R[];
  /** 図の幅（chartWidth で丸めたもの） */
  W: number;
  /** 行の高さ */
  rh: number;
  /** 波形の右端 */
  xe: number;
  /** 行より前に描くもの（選んだ列・罫線・軸の文字・今の線など） */
  head: (b: ChartBox) => string;
  /** 行より後に描くもの */
  tail?: (b: ChartBox) => string;
  /** 行の名前（HTML） */
  label: (r: R) => string;
  /** 波形と、その上の飾り */
  wave: (r: R, y: RowY, b: ChartBox) => string;
  /** 右に出す今の値 */
  value: (r: R) => string;
}

/** 縦の罫線と、その下の軸の文字 */
export const chartGrid = (b: ChartBox, x: number, label: string): string =>
  `<path class="cg" d="M${x} 0V${b.H0}"/><text class="ca" x="${x}" y="${b.H - 4}" text-anchor="middle">${label}</text>`;

/** 波形の右端（今）の縦線 */
export const chartCursor = (b: ChartBox): string => `<path class="cs" d="M${b.xe} 0V${b.H0}"/>`;

/** タイミングチャートの SVG を組む */
export function timingChart<R extends { k: string }>(sp: ChartSpec<R>): string {
  const { rows, W, rh, xe } = sp;
  const H0 = rows.length * rh + 6,
    H = H0 + AXIS_H,
    b: ChartBox = { W, H, H0, xe, rh };
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${sp.head(b)}`;
  rows.forEach((r, j) => {
    const y0 = j * rh + 4,
      y: RowY = { y0, yh: y0 + 3, yl: y0 + rh - 5 },
      ty = y0 + rh / 2 + 4;
    s += `<text class="cl ${r.k}" x="${CHART_LW - 7}" y="${ty}" text-anchor="end">${sp.label(r)}</text>`;
    s += sp.wave(r, y, b);
    s += `<text class="cv ${r.k}" x="${rd(xe + 3 + CHART_RV / 2)}" y="${ty}" text-anchor="middle">${sp.value(r)}</text>`;
  });
  return `${s}${sp.tail?.(b) ?? ''}</svg>`;
}
