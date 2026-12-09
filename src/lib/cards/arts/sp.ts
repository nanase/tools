import { fx, hn, P } from '../draw';

export const loop = 2;

/* スペクトラムアナライザ: 測るたびにピークと雑音の床がゆらぐ。ゆらぎは 2 秒（24 回）でくり返す */
export function art(t: number): string {
  const T = Math.floor(t * 12) % 24,
    pk = [
      [22, 32],
      [44, 15],
      [67, 9],
      [91, 6],
    ];
  return (
    P('c d', 'M4 44H116') +
    P(
      'a',
      fx(
        (x) => {
          let y = 41 + (x - 4) * 0.018 + (t ? 1.6 * (hn(x * 3.1 + T * 17) - 0.5) : 0);
          pk.forEach(([px, h], j) => {
            y -= h * (t ? 0.75 + 0.5 * hn(T * 7 + j) : 1) * Math.exp(-(((x - px) / 1.8) ** 2));
          });
          return Math.min(44, y);
        },
        4,
        116,
        112,
      ),
    )
  );
}
