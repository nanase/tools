/** テープの音を区切って作るときの、長さと大きさの決まり。Worker（render.ts）と画面の両方で使う */
import { FS } from './head';
import { play, type Src, type Tape } from './tape';

/** 左右の音 */
export type Stereo = [Float32Array, Float32Array];

/** 1 度に作る長さと、次の区切りへなめらかにつなぐために余分に作る長さ [サンプル] */
export const CHUNK = FS / 2;
export const TAIL = 480;
/** song は曲の番号、ver はテープの条件の番号 */
export type Ask = { song: number; src: Stereo } | { song: number; ver: number; t: Tape; at: number };
export interface Made {
  song: number;
  ver: number;
  /** 何番目の区切りか */
  c: number;
  d: Stereo;
}

/** 繰り返して鳴らす音 */
export const looped =
  (x: Float32Array): Src =>
  (i) =>
    x[((i % x.length) + x.length) % x.length];

/** 大きさを比べる位置の数（左右それぞれ）と、1 か所の長さ [サンプル]・倍率の上限 */
const PROBES = 8,
  PROBE = FS / 5,
  MOST = 4;
/**
 * 録音レベルとバイアスを変えたテープの音を、元の音と同じくらいの大きさにそろえる倍率。
 * ほかの変化では、音が小さくなることも変化の一部なのでそろえない
 */
export function evenOut(x: Stereo, t: Tape): number {
  if (t.level === 0 && t.bias === 100) return 1;
  let a = 0,
    b = 0;
  x.forEach((s, ch) => {
    const src = looped(s);
    for (let k = 0; k < PROBES; k++) {
      const from = Math.floor((s.length * (k + ch / 2)) / PROBES),
        { y } = play(src, t, ch, from, PROBE);
      for (let i = 0; i < PROBE; i++) {
        a += src(from + i) ** 2;
        b += y[i] ** 2;
      }
    }
  });
  /* 音がほとんどなければ、比べる相手がノイズだけになる */
  if (a < 1e-8 * 2 * PROBES * PROBE) return 1;
  return Math.max(1 / MOST, Math.min(MOST, Math.sqrt(a / (b || 1))));
}
