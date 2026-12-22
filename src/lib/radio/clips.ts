/** 停止中の図と測定に使う、音の断片。音楽の全体は復号しない。FM ラジオと AM ラジオで使う */
import { clipUrl, type TrackId } from './tracks';

/** 左右の音 */
export type Pcm = readonly [Float32Array, Float32Array];

/** 断片の標本化周波数 [Hz]。測定もこの速さで行う */
export const CLIP_FS = 48000;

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

/** 読んで復号する。途中で読めなくなったときと、分からない形式のときは null */
async function decode(from: Blob | Response): Promise<Pcm | null> {
  try {
    const a = await new OfflineAudioContext(2, 1, CLIP_FS).decodeAudioData(await from.arrayBuffer()),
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
 * 利用者のファイルの、再生位置 at（0〜1）のあたりの n 点の断片。ファイルの一部だけを復号する。途中から復号できない
 * 形式（m4a など）は先頭から取り、それもできなければ null。断片より短いファイルは、くり返して長さをそろえる
 */
export async function fileClip(f: File, at: number, n: number): Promise<Pcm | null> {
  for (const from of [Math.floor(f.size * Math.min(0.97, Math.max(0, at))), 0]) {
    const pcm = await decode(f.slice(from, from + CUT));
    if (pcm && pcm[0].length >= n) return pcm;
    if (!from) return pcm && looped(pcm, n);
  }
  return null;
}
