/** 試聴に使う 2 秒の繰り返し。低い音のベース、高い音のシンバルとベルが入る */
import { parkMiller } from '@lib/num/rng';

const TAU = 2 * Math.PI,
  /** 8 分音符の長さ [s] と、繰り返しに入る数 */
  BEAT = 0.25,
  BEATS = 8;
/** スピーカの抵抗 [Ω] */
export const OHM = 8;

/** 標本化周波数 fs の波形。終わりを越えた響きは初めに足す */
export function loop(fs: number): Float32Array<ArrayBuffer> {
  const n = Math.round(fs * BEAT * BEATS),
    d = new Float32Array(n),
    rnd = parkMiller(7),
    add = (at: number, len: number, f: (t: number) => number): void => {
      const from = Math.round(at * fs);
      for (let i = 0; i < len * fs; i++) d[(from + i) % n] += f(i / fs);
    };
  [98, 98, 147, 131].forEach((f, k) => {
    add(
      k * BEAT * 2,
      0.42,
      (t) => 0.5 * Math.min(1, t * 200) * Math.exp(-t * 5) * (Math.sin(TAU * f * t) + 0.4 * Math.sin(2 * TAU * f * t)),
    );
  });
  /* シンバル。雑音の差分で、低い成分を減らす */
  let was = 0;
  for (let k = 0; k < BEATS; k++)
    add(k * BEAT, 0.09, (t) => {
      const x = rnd() * 2 - 1,
        y = x - was;
      was = x;
      return 0.16 * Math.exp(-t * (k % 4 === 2 ? 28 : 60)) * y;
    });
  [1568, 1976, 2349, 1976].forEach((f, k) => {
    add((k * 2 + 1) * BEAT, 0.4, (t) => 0.08 * Math.min(1, t * 400) * Math.exp(-t * 9) * Math.sin(TAU * f * t));
  });
  return d;
}

/** コンデンサ c [F] とスピーカの 1 次のハイパスフィルタ。双一次変換した IIR フィルタの [分子, 分母] */
export function highpass(c: number, fs: number): [[number, number], [number, number]] {
  const k = 2 * fs * OHM * c;
  return [
    [k, -k],
    [k + 1, 1 - k],
  ];
}
