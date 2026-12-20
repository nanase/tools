/** 停止中の図と測定に使う、音の断片。音楽の全体は復号しない */
import { MEASURE_FS, type Pcm, SNAP_AUDIO, SNAP_EVERY, type Snap } from './measure';
import { clipUrl, type TrackId } from './tracks';
import { BLOCK } from './tx';

/** 停止中の図に使う長さと、混信の測定に使う長さ（48 kHz の標本の数。まとまり 128 点の倍数） */
export const STILL_SAMPLES = 11264,
  REF_SAMPLES = 24064;

/** n 点ごとに区切り、いちばん音の大きい区間を返す。n 点に足りなければ null */
export function loudest([l, r]: Pcm, n: number): Pcm | null {
  let best = -1,
    at = 0;
  for (let i = 0; i + n <= l.length; i += n) {
    let e = 0;
    for (let k = 0; k < n; k += 8) e += l[i + k] ** 2 + r[i + k] ** 2;
    if (e > best) {
      best = e;
      at = i;
    }
  }
  return best < 0 ? null : [l.slice(at, at + n), r.slice(at, at + n)];
}

/** 短い音をくり返して n 点にする。空なら null */
export function looped(pcm: Pcm, n: number): Pcm | null {
  const len = pcm[0].length;
  if (!len) return null;
  const fill = (x: Float32Array) => Float32Array.from({ length: n }, (_, i) => x[i % len]);
  return [fill(pcm[0]), fill(pcm[1])];
}

/** 無音の断片。音を取り出せないときの図に使う */
export const silentClip = (): Pcm => [new Float32Array(STILL_SAMPLES), new Float32Array(STILL_SAMPLES)];

/** 隣り合う表示用の断片の間隔 [標本] */
const HOP = SNAP_EVERY * BLOCK;
/**
 * 直前に鳴らした所の控え。一部だけでは復号できない形式のファイルでも、止めたときに図を描けるようにする。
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

/** 読んで復号する。途中で読めなくなったときと、分からない形式のときは null */
async function decode(from: Blob | Response): Promise<Pcm | null> {
  try {
    const a = await new OfflineAudioContext(2, 1, MEASURE_FS).decodeAudioData(await from.arrayBuffer()),
      l = a.getChannelData(0);
    return [l, a.numberOfChannels > 1 ? a.getChannelData(1) : l];
  } catch {
    return null;
  }
}

const clips = new Map<TrackId, Promise<Pcm | null>>();

/** 同梱の番組の断片。1 度読んだものは取っておく */
export function trackClip(base: string, id: TrackId): Promise<Pcm | null> {
  let p = clips.get(id);
  if (!p) {
    p = fetch(clipUrl(base, id)).then(
      (r) => (r.ok ? decode(r) : null),
      () => null,
    );
    clips.set(id, p);
    /* 読めなかったことは覚えない */
    void p.then((v) => v || clips.delete(id));
  }
  return p;
}

/** ファイルから切り出す大きさ [バイト] */
const CUT = 400_000;

/**
 * 利用者のファイルの、再生位置 at（0〜1）のあたりの断片。ファイルの一部だけを復号する。途中から復号できない形式
 * （m4a など）は先頭から取り、それもできなければ null。断片より短いファイルは、くり返して長さをそろえる
 */
export async function fileClip(f: File, at: number): Promise<Pcm | null> {
  for (const from of [Math.floor(f.size * Math.min(0.97, Math.max(0, at))), 0]) {
    const pcm = await decode(f.slice(from, from + CUT));
    if (pcm && pcm[0].length >= STILL_SAMPLES) return pcm;
    if (!from) return pcm && looped(pcm, STILL_SAMPLES);
  }
  return null;
}
