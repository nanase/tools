import { mod, P, r1 } from '../draw';

/** 候補の大きさの棒（上から 可逆の PNG・減色の PNG・JPEG・下限を割った候補）。長さはカードの単位 */
const IO_BARS = [
  { len: 62, cls: 'b' },
  { len: 38, cls: 'c' },
  { len: 21, cls: 'c', best: true },
  { len: 14, cls: 'c d' },
] as const;

export const loop = 3.8;

const ease = (u: number): number => 1 - (1 - u) * (1 - u);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/*
 * 画像の最適化: 左の画像の横で、候補の大きさの棒が 1 本ずつ伸び、
 * 下限を満たす最も短い棒が黄色になる（右に小さな印）。止まっているときは選び終えた絵
 */
export function art(t: number): string {
  const T = t ? mod(t, loop) : loop;
  /* 画像: 枠・山・太陽 */
  let s =
    P('c t', 'M4 4H44V44H4Z') +
    P('c t', 'M4 36.8L16.8 20.8L24.8 29.6L32 24L44 38.4') +
    P('c t', 'M31.2 13.6a4 4 0 1 0 8 0a4 4 0 1 0 -8 0') +
    P('c t', 'M50 4V44');
  IO_BARS.forEach((b, i) => {
    const u = ease(clamp01((T - 0.15 - i * 0.55) / 0.45));
    if (u <= 0) return;
    const y = 9 + i * 10,
      x1 = r1(52 + b.len * u),
      hi = 'best' in b && T >= 2.6;
    s += P(hi ? 'a' : b.cls, `M52 ${y}H${x1}`);
    if (hi) s += P('fa', `M${x1 + 3} ${y - 2.5}h5v5h-5Z`);
  });
  return s;
}
