/** FM ラジオの停止中の図と測定に使う、音の断片の長さと、直前に再生した部分の記録。読み込みは lib/radio/clips.ts */
import { looped } from '@lib/radio/clips';
import { type Pcm, SNAP_AUDIO, SNAP_EVERY, type Snap } from './measure';
import { BLOCK } from './tx';

/** 停止中の図に使う長さと、混信の測定に使う長さ（48 kHz のサンプルの数。まとまり 128 点の倍数） */
export const STILL_SAMPLES = 11264,
  REF_SAMPLES = 24064;

/** 無音の断片。音を取り出せないときの図に使う */
export const silentClip = (): Pcm => [new Float32Array(STILL_SAMPLES), new Float32Array(STILL_SAMPLES)];

/** 隣り合う表示用の断片の間隔 [サンプル] */
const HOP = SNAP_EVERY * BLOCK;
/**
 * 直前に再生した部分の記録。一部だけでは復号できない形式のファイルでも、止めたときに図を描けるようにする。
 * 表示用の断片から、重なっていない分をつなぐ
 */
export class Played {
  private l: Float32Array[] = [];
  private r: Float32Array[] = [];

  clear(): void {
    this.l = [];
    this.r = [];
  }
  push(s: Snap): void {
    for (const [list, x] of [[this.l, s.srcL] as const, [this.r, s.srcR] as const]) {
      list.push(x.slice(SNAP_AUDIO - HOP));
      if (list.length * HOP > STILL_SAMPLES + HOP) list.shift();
    }
  }
  /** まだ鳴らしていなければ null */
  get pcm(): Pcm | null {
    const join = (list: Float32Array[]) => {
        const out = new Float32Array(list.length * HOP);
        list.forEach((x, i) => {
          out.set(x, i * HOP);
        });
        return out.slice(-STILL_SAMPLES);
      },
      pcm: Pcm = [join(this.l), join(this.r)];
    return looped(pcm, STILL_SAMPLES);
  }
}
