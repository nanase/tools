import { hn, P, r1, TAU } from '../draw';

export const loop = 4;

/* MP3: 周波数の棒をローパスが右から削る。捨てた高音は細い線になり、残りの棒が伸びる */
export function art(t: number): string {
  const xc = 66 + 34 * Math.sin((TAU * t) / 4);
  let keep = '',
    gone = '';
  for (let i = 0; i < 28; i++) {
    const x = 6 + i * 4,
      h = 34 * Math.exp(-i / 14) * (0.55 + 0.45 * hn(i + 90)) + 3,
      gain = 1 + (0.35 * (100 - xc)) / 34;
    if (x < xc) keep += `M${x} 45V${r1(45 - Math.min(40, h * gain))}`;
    else gone += `M${x} 45V${r1(45 - h)}`;
  }
  return P('c t g', gone) + P('a', keep) + P('b t', `M${r1(xc)} 4V46`);
}
