/** 聴き比べる音: FM ラジオのページと同じ曲、2 つの高さの音、選んだ音楽ファイル */
import { musicUrl, TRACKS, type TrackId } from '@lib/radio/tracks';
import type { PickItem } from '@lib/ui/pick-menu';
import { CHUNK, type Stereo } from './chunks';
import { FS } from './head';

export type SourceId = TrackId | 't400' | 't8000' | 'file';
/** 「音」のメニューの最後の項目。選ぶとファイルを選ぶ画面が開く */
export const OPEN = 'open';
/** 聴く長さ [s]。くり返し鳴らす */
export const LONG = 24;
/** 曲のどこから使うか [s] */
const FROM: Record<TrackId, number> = { jazz: 34, techno: 48, piano: 0, voice: 17 };
const TONES = { t400: 400, t8000: 8000 } as const;
/** 高さの決まった音の大きさと、曲の両端をなめらかにする長さ [s] */
const TONE_GAIN = 0.5,
  EDGE = 0.04;

export const SOURCES: readonly PickItem<SourceId>[] = [
  ...TRACKS.map((t) => ({ v: t.id, name: t.name, note: t.title })),
  { v: 't400', name: '低い音（400 Hz）', note: '歪みと回転むらが分かりやすい' },
  { v: 't8000', name: '高い音（8 kHz）', note: 'ヘッドの汚れや傾きで消えやすい' },
];
export const SOURCE_ITEMS: readonly PickItem[] = [
  ...SOURCES,
  { v: 'file', name: '選んだ曲', note: '' },
  { v: OPEN, name: '音楽ファイルを選択…', tag: `先頭の ${LONG} 秒`, note: 'WAV・MP3・FLAC など' },
];

const decode = (b: ArrayBuffer): Promise<AudioBuffer> => new OfflineAudioContext(2, 1, FS).decodeAudioData(b);
/** 両端をなめらかにし、いちばん大きい所を 1 にそろえて、CHUNK の倍数の長さにする */
export function trim(ch: readonly Float32Array[], from: number): Stereo {
  const left = Math.max(0, Math.min(LONG * FS, ch[0].length - from)),
    n = Math.max(1, Math.ceil(left / CHUNK)) * CHUNK,
    peak = ch.reduce((p, c) => {
      for (let i = 0; i < left; i++) p = Math.max(p, Math.abs(c[from + i]));
      return p;
    }, 0.01),
    e = FS * EDGE,
    one = (c: Float32Array): Float32Array =>
      Float32Array.from({ length: n }, (_, i) =>
        i < left ? (c[from + i] / peak) * Math.min(1, i / e, (left - i) / e) : 0,
      );
  return [one(ch[0]), one(ch[ch.length - 1])];
}
export async function load(id: Exclude<SourceId, 'file'>, base: string): Promise<Stereo> {
  if (id === 't400' || id === 't8000') {
    /* くり返しの継ぎ目でつながる（高さが整数なので、1 秒でちょうど元に戻る） */
    const x = Float32Array.from(
      { length: LONG * FS },
      (_, i) => TONE_GAIN * Math.sin((2 * Math.PI * TONES[id] * (i % FS)) / FS),
    );
    return [x, x];
  }
  const r = await fetch(musicUrl(base, id));
  if (!r.ok) throw new Error(`${id}: ${r.status}`);
  const b = await decode(await r.arrayBuffer());
  return trim([b.getChannelData(0), b.getChannelData(b.numberOfChannels - 1)], FROM[id] * FS);
}
/** 選んだ音楽ファイルの、先頭の LONG 秒 */
export const fromFile = (b: AudioBuffer): Stereo =>
  trim([b.getChannelData(0), b.getChannelData(Math.min(1, b.numberOfChannels - 1))], 0);
