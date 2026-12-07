/** MathML の要素を文字列で組み立てる部品。JPEG と PNG の動作原理と式が使う */

export const mi = (x: string, up?: boolean): string => `<mi${up ? ' mathvariant="normal"' : ''}>${x}</mi>`;
export const mn = (x: string | number): string => `<mn>${String(x).replace(/^-/, '−')}</mn>`;
export const mo = (x: string): string => `<mo>${x}</mo>`;
export const sub = (b: string, x: string): string => `<msub>${b}${x}</msub>`;
export const sup = (b: string, x: string): string => `<msup>${b}${x}</msup>`;
export const frac = (a: string, b: string): string => `<mfrac>${a}${b}</mfrac>`;
export const row = (...a: string[]): string => `<mrow>${a.join('')}</mrow>`;
export const par = (x: string): string => `<mrow><mo>(</mo>${x}<mo>)</mo></mrow>`;
export const blk = (x: string): string => `<math display="block">${x}</math>`;
export const inl = (x: string): string => `<math>${x}</math>`;
