/** フィルタ設計のページ（biquad・fir・iir）が、今の値を代入した式に使う数値の部品（MathML） */
import { parts, sig } from '@lib/num/format';
import { mn } from '@lib/page/mathml';

/** 量（数値 + 単位）。計算した値は keep で末尾の 0 を残す */
export const qty = (v: number, u: string, s = 4, keep = false): string => {
  const [n, x] = parts(v, u, s, keep);
  return `<mrow><mn>${n}</mn><mspace width="0.17em"/><mi mathvariant="normal">${x}</mi></mrow>`;
};

/** 入力の値 */
export const num = (v: number, s = 4): string => mn(sig(v, s));

/** 計算した値（末尾の 0 を残す） */
export const numR = (v: number, s = 4): string => mn(sig(v, s, true));
