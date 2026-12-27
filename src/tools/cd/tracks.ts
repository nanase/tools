/** 図と計算に使う、隣り合う 3 本のトラックの短い並び。長さの単位はチャンネルビット */
import { byteAt, encode, FRAME_BITS, toChannel } from './encode';
import { BIT_RATE, SPEED } from './travel';

/** 並びの長さ。環状につないで繰り返す */
export const FRAMES = 3,
  BITS = FRAMES * FRAME_BITS;
/** 1 ビットの長さ [µm] */
export const BIT = (SPEED / BIT_RATE) * 1e6;

export interface Track {
  /** ピットの始まりと終わり */
  pits: readonly (readonly [from: number, to: number])[];
  /** ピットの端を 1 とするビット */
  bits: Uint8Array;
}

/** 輪にしたとき、ピットと平らな所が交互に続き、継ぎ目の長さも 3〜11 ビットに入るか */
function closes(ends: readonly number[]): boolean {
  const gap = ends[0] + BITS - ends[ends.length - 1];
  return ends.length % 2 === 0 && gap >= 3 && gap <= 11;
}
/** 音の高さを変えて、並びの違うトラックを作る */
function track(pitch: number): Track {
  const n = 600,
    pcm = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) {
    pcm[2 * i] = 9000 * Math.sin(i * 0.05 * pitch) + 3000 * Math.sin(i * 0.21 + pitch);
    pcm[2 * i + 1] = 8000 * Math.sin(i * 0.043 * pitch + 1) + 2000 * Math.sin(i * 0.33);
  }
  /* 音の途中の、輪にできる所を探す */
  const raw = encode(pcm);
  let bits: Uint8Array, ends: number[];
  let from = 7;
  do {
    bits = toChannel(raw.subarray(32 * from++), FRAMES);
    ends = [...bits.keys()].filter((i) => bits[i]);
  } while (!closes(ends));
  const pits: [number, number][] = [];
  for (let i = 0; i + 1 < ends.length; i += 2) pits.push([ends[i], ends[i + 1]]);
  return { pits, bits };
}
/** 手前・読むトラック・奥 */
export const TRACKS: readonly Track[] = [track(2), track(1), track(3)];
/** 読むトラック */
export const MAIN = TRACKS[1];

/** 1 フレームの 14 ビットのまとまりの数と、並び全体での数 */
const PER_FRAME = 33;
export const SYMBOLS = FRAMES * PER_FRAME;
/** i 番目の 14 ビットのまとまりの始まり */
export const symbolAt = (i: number): number => Math.floor(i / PER_FRAME) * FRAME_BITS + 30 + (i % PER_FRAME) * 17;
/** i 番目のまとまりを 8 ビットに戻す */
export const byteOf = (bits: Uint8Array, i: number): number | undefined => byteAt(bits, symbolAt(i));
/** i 番目のまとまりが、記録したとおりに読めたか */
export function matches(bits: Uint8Array, i: number): boolean {
  const at = symbolAt(i);
  for (let k = at; k < at + 14; k++) if (bits[k] !== MAIN.bits[k]) return false;
  return true;
}
