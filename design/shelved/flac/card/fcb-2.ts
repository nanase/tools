import { mod, P, r1 } from '../draw';

export const loop = 6;

/* FLAC: 値の高い棒が、真ん中で残差の小さな札になり、右で同じ高さの棒に戻る */
const S = 6,
  N = 12,
  V = Array.from({ length: N }, (_, i) => 23 + 10 * Math.sin((i / N) * 2 * Math.PI) + 5 * Math.sin((i / N) * 4 * Math.PI + 1)),
  D = [1, 1, 2, 1, 1, 2, 1, 3, 1, 1, 2, 1];
export function art(t: number): string {
  const o = mod(t / loop, 1) * N * S;
  let bar = '',
    chip = '',
    s = P('c t', 'M4 43H116');
  for (let i = -N; i < 21; i++) {
    const x = 3 + i * S + o;
    if (x < 2 || x > 114) continue;
    const k = mod(i, N),
      f = 1 / (1 + Math.exp((Math.abs(x + 2 - 60) - 19) / 1.7)),
      h = V[k] * (1 - f);
    if (h > 2.5) bar += `M${r1(x)} 43v${r1(-h)}h4v${r1(h)}Z`;
    else for (let j = 0; j < D[k]; j++) chip += `M${r1(x)} ${r1(42.4 - j * 4.6)}v-3.800h4v3.800Z`;
  }
  s += P('fb', bar, ' fill-opacity=".85"') + P('fa', chip);
  return s + P('c d', 'M41 6V43M79 6V43');
}
