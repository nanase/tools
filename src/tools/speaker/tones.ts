/** ページの中で作る音（ベース・太鼓）。どちらも繰り返して鳴らす */
import { parkMiller } from '@lib/num/rng';

const TAU = 2 * Math.PI;
const hz = (n: number): number => 440 * 2 ** ((n - 69) / 12);
/** 繰り返しの終わりへはみ出した響きを、初めに足す */
const put = (d: Float32Array, at: number, n: number, f: (t: number) => number, sr: number): void => {
  for (let i = 0; i < n; i++) d[(at + i) % d.length] += f(i / sr);
};
/** 弦を弾いた低いベース。いちばん低い音は E1（41 Hz） */
export function bass(sr: number): Float32Array<ArrayBuffer> {
  const beat = 60 / 92,
    line: [number, number, number][] = [
      [0, 28, 1.4],
      [1.5, 28, 0.45],
      [2, 40, 0.9],
      [3, 35, 0.9],
      [4, 33, 1.4],
      [5.5, 33, 0.45],
      [6, 45, 0.9],
      [7, 40, 0.9],
      [8, 31, 1.4],
      [9.5, 31, 0.45],
      [10, 43, 0.9],
      [11, 38, 0.9],
      [12, 35, 1.4],
      [13.5, 33, 0.45],
      [14, 31, 0.9],
      [15, 30, 0.9],
    ],
    d = new Float32Array(Math.round(16 * beat * sr));
  for (const [b, note, len] of line) {
    const f = hz(note),
      hold = len * beat,
      parts = Array.from({ length: 14 }, (_, k) => {
        const n = k + 1,
          g = f * n * Math.sqrt(1 + 0.00009 * n * n);
        return [g, (Math.sin(n * Math.PI * 0.19) / n) * (n === 1 ? 1.5 : 1), 0.5 + n * 0.55 + (f * n) / 900] as const;
      });
    put(
      d,
      Math.round(b * beat * sr),
      Math.round((hold + 0.12) * sr),
      (t) => {
        let v = 0;
        for (const [g, a, q] of parts) v += a * Math.exp(-q * t) * Math.sin(TAU * g * t);
        return v * 0.42 * Math.min(1, t / 0.004) * (t > hold ? Math.max(0, 1 - (t - hold) / 0.12) : 1);
      },
      sr,
    );
  }
  return d;
}
/** 和太鼓とバスドラム。低い胴の響きと、皮を打つ音 */
export function drums(sr: number): Float32Array<ArrayBuffer> {
  const beat = 60 / 100,
    d = new Float32Array(Math.round(8 * beat * sr));
  const rnd = parkMiller(7),
    noise = (): number => rnd() * 2 - 1;
  const hit = (b: number, f: number, amp: number, fall: number): void => {
    let ph = 0,
      lp = 0;
    put(
      d,
      Math.round(b * beat * sr),
      Math.round(sr * 1.1),
      (t) => {
        ph += (TAU * f * (1 + 0.9 * Math.exp(-t * 34))) / sr;
        lp += (noise() - lp) * 0.22;
        const over = 0.32 * Math.sin(ph * 1.59) * Math.exp(-t * 11) + 0.18 * Math.sin(ph * 2.14) * Math.exp(-t * 15);
        return (
          0.9 *
          amp *
          Math.min(1, t / 0.0015) *
          (Math.sin(ph) * Math.exp(-t * fall) + over + lp * 0.9 * Math.exp(-t * 60)) *
          Math.max(0, 1 - t / 1.1)
        );
      },
      sr,
    );
  };
  for (const [b, f, a] of [
    [0, 52, 0.62],
    [1.5, 52, 0.4],
    [2, 74, 0.5],
    [3, 52, 0.55],
    [3.5, 74, 0.34],
    [4, 52, 0.62],
    [5, 74, 0.42],
    [5.5, 74, 0.36],
    [6, 52, 0.6],
    [7, 104, 0.4],
    [7.25, 104, 0.32],
    [7.5, 74, 0.45],
  ])
    hit(b, f, a, f < 60 ? 5 : 7.5);
  return d;
}
