/** IMA ADPCM（WAV の DVI ADPCM・モノラル・4 ビット）。ブロックの先頭に値そのものと段階の番号を持つ */
export const STEP = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
  130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060,
  1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484,
  7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
export const INDEX = [-1, -1, -1, -1, 2, 4, 6, 8];
/** 1 ブロックのバイト数とサンプル数（44.1 kHz の推奨値: 256 × 44100 ÷ 11025） */
export const BLOCK = 1024;
export const PER_BLOCK = (BLOCK - 4) * 2 + 1;
const c16 = (v: number) => (v < -32768 ? -32768 : v > 32767 ? 32767 : v);
const c88 = (v: number) => (v < 0 ? 0 : v > 88 ? 88 : v);
export const diff = (code: number, step: number): number => {
  const d = (step >> 3) + (code & 4 ? step : 0) + (code & 2 ? step >> 1 : 0) + (code & 1 ? step >> 2 : 0);
  return code & 8 ? -d : d;
};
export function encodeIma(x: Int16Array): Uint8Array {
  const nb = Math.ceil(x.length / PER_BLOCK),
    out = new Uint8Array(nb * BLOCK);
  let idx = 0;
  for (let k = 0; k < nb; k++) {
    const s = k * PER_BLOCK,
      o = k * BLOCK;
    let p = x[s] ?? 0;
    out[o] = p & 255;
    out[o + 1] = (p >> 8) & 255;
    out[o + 2] = idx;
    for (let i = 1; i < PER_BLOCK; i++) {
      const step = STEP[idx],
        e = (x[s + i] ?? 0) - p;
      let a = Math.abs(e),
        c = 0;
      if (a >= step) {
        c = 4;
        a -= step;
      }
      if (a >= step >> 1) {
        c |= 2;
        a -= step >> 1;
      }
      if (a >= step >> 2) c |= 1;
      if (e < 0) c |= 8;
      p = c16(p + diff(c, step));
      idx = c88(idx + INDEX[c & 7]);
      const q = o + 4 + ((i - 1) >> 1);
      out[q] |= (i - 1) & 1 ? c << 4 : c;
    }
  }
  return out;
}
/** at から後ろをブロックごとに戻す。段階の番号が範囲の外なら、端の値にして続ける */
export function decodeIma(b: Uint8Array, at: number): Int16Array {
  const n = b.length - at,
    nb = Math.ceil(n / BLOCK),
    y = new Int16Array(nb * PER_BLOCK);
  let w = 0;
  for (let k = 0; k < nb; k++) {
    const o = at + k * BLOCK,
      e = Math.min(o + BLOCK, b.length);
    if (e - o < 4) break;
    let p = ((b[o] | (b[o + 1] << 8)) << 16) >> 16,
      idx = c88(b[o + 2]);
    y[w++] = p;
    for (let q = o + 4; q < e; q++)
      for (let h = 0; h < 8; h += 4) {
        const c = (b[q] >> h) & 15;
        p = c16(p + diff(c, STEP[idx]));
        idx = c88(idx + INDEX[c & 7]);
        y[w++] = p;
      }
  }
  return y.subarray(0, w);
}
