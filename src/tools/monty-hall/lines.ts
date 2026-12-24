/** 司会者のせりふ。勝負の状態から文を決める */
import { type Game, type Outcome, outcome } from './game';
import type { Rule } from './rule';

/** 途中で改行しない「はずれ」 */
const MISS = [...'はずれ'].join('\u2060');
export const askPick = (r: Rule): string => `当たりは ${r.k} 枚です。扉を選んでください。`;
export const NO_OFFER = '今回は交換なしです。選んだ扉を開けます。';
export const OPENING = 'では、ほかの扉を開けます。';
export const noOffer = (hit: boolean): string =>
  `${hit ? '当たりです。' : 'はずれです。'}交換がなかったので、勝率に数えません。`;
export const openedCar = (r: Rule): string =>
  `当たりの扉を開けてしまいました。${r.lose ? 'この回は負けに数えます。' : 'この回は勝率に数えません。'}`;
/** はずれの扉を開け終えた後。opened は開けた扉、left は変えられる扉（番号は 0 から） */
export function askSwap(opened: readonly number[], left: readonly number[]): string {
  const miss = opened.length > 1 ? `どれも${MISS}です。` : `${opened[0] + 1} 番の扉は${MISS}です。`;
  return `${miss}${left.length > 1 ? `変えるなら残りの ${left.length}\u00a0枚から選んでください。` : `${left[0] + 1} 番に変えますか？`}`;
}
/** 自分で選んだ後。j は最後に選んだ扉 */
export function result(g: Game, j: number): string {
  const win = g.cars[j],
    rest = g.cars.flatMap((_, i) => (i === g.first || g.opened.includes(i) ? [] : [i])),
    cars = rest.filter((i) => g.cars[i]).length;
  let why: string;
  if (j !== g.first) {
    if (win) why = g.cars[g.first] ? '最初の扉も当たりでした。' : '変えて正解でした。';
    else if (g.cars[g.first]) why = '最初の扉が当たりでした。';
    else why = cars ? '当たりは別の扉にありました。' : '最初の扉もはずれでした。';
  } else if (rest.length > 1) why = `残りの ${rest.length} 枚のうち、当たりは ${cars} 枚でした。`;
  else if (win) why = cars ? '残りの扉も当たりでした。' : '変えなくて正解でした。';
  else why = cars ? '変えれば当たりでした。' : '残りの扉もはずれでした。';
  return `${win ? '当たりです。' : 'はずれです。'}${why}`;
}
const AUTO: Readonly<Record<Outcome, string>> = {
  no: '今回は交換なしです。',
  open: '当たりの扉を開けてしまいました。',
  both: '変えても変えなくても当たりです。',
  stay: '変えなければ当たりです。',
  swap: '変えれば当たりです。',
  none: '変えても変えなくてもはずれです。',
};
/** 自動の 1 回の結果 */
export const auto = (g: Game): string => AUTO[outcome(g)];
