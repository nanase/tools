import { mod, P, r1 } from '../draw';

export const loop = 3;

/* リスト・キュー・スタック: 左はバーを積むスタック、右はバーが流れるキュー */
export function art(t: number): string {
  const u = mod(t, 3) / 3,
    count = 1 + Math.round(5 * Math.abs(2 * u - 1)),
    W = [30, 26, 22, 18, 14, 10];
  let pile = '',
    top = '',
    bars = '',
    head = '';
  for (let i = 0; i < count; i++) {
    const d = `M${r1(24 - W[i] / 2)} ${42 - i * 5}h${W[i]}v3.6h-${W[i]}Z`;
    if (i === count - 1) top = d;
    else pile += d;
  }
  const H = [14, 26, 10, 32, 20, 28, 12, 22];
  H.forEach((h, i) => {
    const x = 58 + mod(i * 7.5 + u * 60, 60),
      d = `M${r1(x - 2.6)} ${44 - h}h5.2v${h}h-5.2Z`;
    if (x > 110) head += d;
    else bars += d;
  });
  return (
    P('c', 'M6 8V45H42V8M58 8H118M58 45H118') +
    P('fc', pile + bars) +
    P(u < 0.5 ? 'fb' : 'fa', top) +
    (head ? P('fb', head) : '')
  );
}
