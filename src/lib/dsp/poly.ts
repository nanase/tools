/** デジタルフィルタの多項式の計算（DOM に依存しない）。pole-zero と electric-guitar が使う */

/** 実係数の多項式の積 */
export function polyMul(a: readonly number[], b: readonly number[]): number[] {
  const o = new Array<number>(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) o[i + j] += a[i] * b[j];
  return o;
}
