/** 実物の電卓でかかる時間。命令の数は US 3,934,233 の Table II のくり返しの長さから数えた */
import type { Ev, Key, Why } from './machine';

/** 命令 1 つの時間 [s]。走査の線の 1 本に電圧をかける時間も同じ。0.26〜0.4 ミリ秒の中ほど */
export const STEP_S = 0.00033;

const COST: Readonly<Partial<Record<Why, number>>> = {
  justify: 5,
  show: 7,
  load: 12,
  align: 5,
  order: 3,
  add: 10,
  sub: 10,
  mulcopy: 9,
  muladd: 4,
  mulnext: 3,
  divcopy: 12,
  divtest: 2,
  divsub: 3,
  divnext: 4,
  norm: 5,
  keep: 9,
  key: 6,
  mark: 0,
};
/** 計算の種類を覚える手順と、小数点の位置を決めて表示に備える手順 */
const HEAD = 20,
  TAIL = 32;

/** 押したキーが分かってから答えを表示するまでの命令の数 */
export const steps = (key: Key, evs: readonly Ev[]): number =>
  evs.reduce((n, e) => n + (COST[e.why] ?? 4), /[-+*/=]/.test(key) ? HEAD + TAIL : 0);
export const seconds = (key: Key, evs: readonly Ev[]): number => steps(key, evs) * STEP_S;
