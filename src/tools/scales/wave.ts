/** 1 音の波形。倍音を足し合わせて作る */
import type { TIMBRES } from './params';

export type Timbre = (typeof TIMBRES)[number][0];
/** いちばん下の音の高さ [Hz]。どの音階でもそろえる。ピアノの中央のド */
export const BASE = 261.63;
/** 弦をはじく位置（弦の長さに対する割合） */
const PLUCK = 0.18;
/** 倍音ごとの大きさ */
const PARTS: Record<Timbre, readonly number[]> = {
  sine: [1],
  pipe: [1, 0.32, 0.16, 0.05, 0.03],
  string: Array.from(
    { length: 12 },
    (_, k) => Math.sin((k + 1) * Math.PI * PLUCK) / (k + 1) ** 1.15 / Math.sin(Math.PI * PLUCK),
  ),
};
/** 音色ごとの波形の最大値 */
const PEAK: Record<Timbre, number> = { string: 0.6, pipe: 0.34, sine: 0.4 };
/** 弦の音の長さ [s] */
const RING = 2.6;
/** 消え際の長さ [s] */
const OFF = 0.1;

/** 高さ f [Hz]・長さ dur [s] の音を作る。弦は長さによらず自然に減る */
export function render(kind: Timbre, f: number, dur: number, fs: number): Float32Array<ArrayBuffer> {
  const pluck = kind === 'string',
    len = pluck ? RING : dur + 0.12,
    n = Math.ceil(len * fs),
    x = new Float32Array(n),
    rise = pluck ? 0.003 : 0.045;
  PARTS[kind].forEach((a, k) => {
    const h = f * (k + 1);
    if (h > fs * 0.45) return;
    /* 正弦波は、前の 2 点から次の点を求める漸化式で作る */
    const w = (2 * Math.PI * h) / fs,
      c = 2 * Math.cos(w),
      fall = pluck ? Math.exp(-(1.5 + 0.85 * k) / fs) : 1;
    let y1 = 0,
      y2 = -Math.sin(w),
      e = a;
    for (let i = 0; i < n; i++) {
      x[i] += y1 * e;
      const y = c * y1 - y2;
      y2 = y1;
      y1 = y;
      e *= fall;
    }
  });
  let top = 0;
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    x[i] *= Math.min(1, t / rise) * Math.min(1, (len - t) / OFF);
    top = Math.max(top, Math.abs(x[i]));
  }
  const g = PEAK[kind] / top;
  for (let i = 0; i < n; i++) x[i] *= g;
  return x;
}
