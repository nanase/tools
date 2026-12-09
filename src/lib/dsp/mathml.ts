/** デジタルフィルタの式（MathML）に共通の部品 */
import { MI, mi, mn, row, sup } from '@lib/page/mathml';

/** z の −k 乗 */
export const zi = (k: number): string => sup(mi('z'), row(MI, mn(k)));
/** x[n]・x[n − k] */
export const sq = (v: string, k = 0): string =>
  row(mi(v), '<mo stretchy="false">[</mo>', mi('n'), k ? MI + mn(k) : '', '<mo stretchy="false">]</mo>');
