/** 交流の電圧と電流を表すベクトル（フェーザ）。長さが実効値、向きが位相 */

/** [実部, 虚部]。電圧なら V、電流なら A の実効値 */
export type Phasor = readonly [re: number, im: number];

export const ZERO: Phasor = [0, 0];

/** 実効値 v・位相 deg [°] のベクトル */
export const polar = (v: number, deg: number): Phasor => {
  const a = (deg * Math.PI) / 180;
  return [v * Math.cos(a), v * Math.sin(a)];
};
export const add = (a: Phasor, b: Phasor): Phasor => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Phasor, b: Phasor): Phasor => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Phasor, k: number): Phasor => [a[0] * k, a[1] * k];
export const sum = (list: readonly Phasor[]): Phasor => list.reduce(add, ZERO);

/** 実効値 */
export const rms = (a: Phasor): number => Math.hypot(a[0], a[1]);
/** 位相 th [rad] での瞬時値。山の高さは実効値の √2 倍になる */
export const instant = (a: Phasor, th: number): number => Math.SQRT2 * (a[0] * Math.cos(th) - a[1] * Math.sin(th));
/** a を b へ、時定数 tau [秒] で dt 秒ぶん近づける */
export const approach = (a: Phasor, b: Phasor, dt: number, tau: number): Phasor =>
  add(a, scale(sub(b, a), 1 - Math.exp(-dt / tau)));
