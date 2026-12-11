/** デジタルフィルタの式（MathML）に共通の部品 */
import { EQ, frac, MI, mi, mn, one, PL, row, sub, sup } from '@lib/page/mathml';

/** z の −k 乗 */
export const zi = (k: number): string => sup(mi('z'), row(MI, mn(k)));
/** x[n]・x[n − k] */
export const sq = (v: string, k = 0): string =>
  row(mi(v), '<mo stretchy="false">[</mo>', mi('n'), k ? MI + mn(k) : '', '<mo stretchy="false">]</mo>');
/** i = a から b までの和 */
export const sum = (i: string, a: string, b: string): string =>
  `<munderover><mo>&#x2211;</mo>${row(mi(i), EQ, a)}${b}</munderover>`;
/** i = a から b までの積 */
export const prod = (i: string, a: string, b: string): string =>
  `<munderover><mo>&#x220F;</mo>${row(mi(i), EQ, a)}${b}</munderover>`;
/** 下の添字だけの和・積（∑ や ∏ の下に i）。添字は文字。lib/page/mathml.ts の sumI は ∑ を文字で書くので、出力の文字列が違う */
export const sumUnder = (i: string): string => `<munder><mo>&#x2211;</mo>${mi(i)}</munder>`;
export const prodUnder = (i: string): string => `<munder><mo>&#x220F;</mo>${mi(i)}</munder>`;
/** 双2次の縦続の i 段目の分数 (b0i + b1i z⁻¹ + b2i z⁻²) / (1 + a1i z⁻¹ + a2i z⁻²) */
export function sosFrac(): string {
  const c = (x: string, j: number) => sub(mi(x), row(mn(j), mi('i')));
  return frac(
    row(c('b', 0), PL, c('b', 1), zi(1), PL, c('b', 2), zi(2)),
    row(one, PL, c('a', 1), zi(1), PL, c('a', 2), zi(2)),
  );
}
