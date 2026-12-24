/** 録音と再生の補正（RIAA）。3180・318・75 µs の 3 つの時定数で決まり、1 kHz で 1 倍にそろえる */
import { FS } from './disc';

/** 2 次のフィルタの係数 */
export type Biquad = readonly [b0: number, b1: number, b2: number, a1: number, a2: number];

/**
 * play が真なら再生、偽なら録音の補正。双一次変換で求める。
 * 録音の補正は高い音ほど際限なく強めるので、7.5 µs の時定数を足して頭打ちにする。この値にすると、
 * 標本化でずれる高い音の特性も補われ、20 kHz まで規格との差が 1 dB に収まる
 */
export function riaa(play: boolean, fs = FS): Biquad {
  const c = 2 * fs,
    k = (t: number): readonly [number, number] => [1 + c * t, 1 - c * t],
    mul = (p: readonly [number, number], q: readonly [number, number]) =>
      [p[0] * q[0], p[0] * q[1] + p[1] * q[0], p[1] * q[1]] as const,
    up = mul(k(3180e-6), k(75e-6)),
    down = mul(k(318e-6), k(7.5e-6)),
    [b, a] = play ? [down, up] : [up, down],
    q: Biquad = [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]],
    g = gainAt(q, 1000, fs);
  return [q[0] / g, q[1] / g, q[2] / g, q[3], q[4]];
}

/** 周波数 f [Hz] での倍率 */
export function gainAt([b0, b1, b2, a1, a2]: Biquad, f: number, fs = FS): number {
  const w = (2 * Math.PI * f) / fs,
    m = (x: number, y: number, z: number) =>
      Math.hypot(x + y * Math.cos(w) + z * Math.cos(2 * w), y * Math.sin(w) + z * Math.sin(2 * w));
  return m(b0, b1, b2) / m(1, a1, a2);
}
