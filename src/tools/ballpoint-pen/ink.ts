/** インクの性質と、線の太さ・濃さの計算。値の出典は SOURCES.md */

export type InkKey = 'oil' | 'gel' | 'water';
export type BallKey = '0.5' | '0.7' | '1.0';

export interface Ink {
  name: string;
  /** 線の色（sRGB） */
  rgb: readonly [number, number, number];
  /** ボールの直径 [mm] ごとの線の太さ [mm] */
  width: Readonly<Record<BallKey, number>>;
  /** せん断速度 [1/s] での粘度 [mPa·s] */
  eta: (g: number) => number;
}

export const INKS: Readonly<Record<InkKey, Ink>> = {
  oil: { name: '油性', rgb: [14, 32, 92], width: { '0.5': 0.21, '0.7': 0.23, '1.0': 0.3 }, eta: () => 5000 },
  gel: {
    name: 'ゲル',
    rgb: [12, 34, 110],
    width: { '0.5': 0.25, '0.7': 0.3, '1.0': 0.37 },
    eta: (g) => 10 + 11000 * Math.max(1, g) ** -0.87,
  },
  water: { name: '水性', rgb: [22, 48, 124], width: { '0.5': 0.25, '0.7': 0.3, '1.0': 0.37 }, eta: () => 5 },
};

/** ボールとチップのすき間 [mm] */
export const GAP = 0.02;
/** 書く速さ [mm/s] のときに、すき間のインクにかかるせん断速度 [1/s] */
export const shearRate = (v: number): number => v / GAP;
/** 滑らずに転がるボールの 1 秒あたりの回転数 */
export const spin = (v: number, ball: number): number => v / (Math.PI * ball);

/** 傾きの範囲 [rad]。紙となす角で、90° が垂直 */
export const TILT = { min: 0.52, max: Math.PI / 2, first: (62 * Math.PI) / 180 } as const;
/** チップの縁の位置（ボールの中心から、半径を 1 とした軸方向と半径方向） */
const LIP = { s: 0.27, r: 1.045 } as const;
/** チップの縁と紙のすき間（ボールの半径を 1 とする）。負なら縁が紙に当たる */
export const lipGap = (tilt: number): number => 1 - LIP.s * Math.sin(tilt) - LIP.r * Math.cos(tilt);

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** a から b へ滑らかに 0〜1 */
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 縁が紙に当たる強さ 0〜1 */
export const touchOf = (tilt: number): number => smooth(0.03, -0.05, lipGap(tilt));

export interface Pressing {
  ink: InkKey;
  /** 書く速さ [mm/s] */
  v: number;
  /** 書き始めてからの長さ [mm] */
  run: number;
  /** ボールの周りに入った空気 0〜1 */
  air: number;
  /** チップの縁が紙に当たる強さ 0〜1 */
  touch: number;
}

/** 速すぎてかすれ始める速さ・かすれきる速さ [mm/s] と、減る割合。見せるために決めた値（SOURCES.md） */
const FADE: Readonly<Record<InkKey, readonly [number, number, number]>> = {
  oil: [60, 190, 0.55],
  gel: [140, 330, 0.35],
  water: [200, 400, 0.15],
};

/** 線の濃さ 0〜1。1 なら切れ目がない */
export function cover({ ink, v, run, air, touch }: Pressing): number {
  const [a, b, k] = FADE[ink];
  let d = 1 - k * smooth(a, b, v);
  if (ink === 'oil') d *= mix(0.45, 1, smooth(0, 1.1, run));
  d *= 1 - 0.93 * smooth(0.25, 0.85, air);
  d *= 1 - 0.62 * touch;
  return clamp01(d);
}

/** 上向きで書いた長さ [mm] に対する空気の入り方と、下向きに戻してから抜ける長さ [mm]。見せるために決めた値 */
const AIR = { oil: 70, gel: 28, water: 28, out: 60 } as const;
/** 長さ ds [mm] を書いた後の空気 */
export const airAfter = (air: number, ink: InkKey, up: boolean, ds: number): number =>
  clamp01(up ? air + ds / AIR[ink] : air - ds / AIR.out);
