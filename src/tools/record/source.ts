/** 刻む音を用意する。曲は FM ラジオのページと同じファイル（lib/radio/tracks.ts）を、選ばれてから読む */
import { musicUrl, TRACKS, type TrackId, trackOf } from '@lib/radio/tracks';
import { type Cut, cutTone } from './cut';
import { FS } from './disc';

export type ToneId = '1000' | '3000' | '10000';
export type SourceId = TrackId | ToneId | 'file';
/** 音の高さを選ぶ、試験用の音 */
export const TONES: readonly (readonly [id: ToneId, name: string, note: string])[] = [
  ['1000', '1 kHz', '試験用の音'],
  ['3000', '3 kHz', '試験用の音'],
  ['10000', '10 kHz', '試験用の音。針先の形による違いが出やすい'],
];
/** 選んだファイルから刻む長さの上限 [s] */
export const LONGEST = 600;

/** 1 枚の盤。title と by はラベルに書く */
export interface Disc {
  cut: Cut;
  title: string;
  by: string;
  /** 左右が同じ音か */
  mono: boolean;
}
export interface Pcm {
  L: Float32Array;
  R: Float32Array;
}

/** 復号した音の、先頭の n サンプルの左右 */
export const pcmOf = (b: AudioBuffer, n = b.length): Pcm => ({
  L: b.getChannelData(0).slice(0, n),
  R: b.getChannelData(b.numberOfChannels > 1 ? 1 : 0).slice(0, n),
});

/** Worker で溝にする。signal で中止すると Worker を終了し、Promise を拒否する */
function press({ L, R }: Pcm, signal: AbortSignal): Promise<Cut> {
  return new Promise((ok, no) => {
    signal.throwIfAborted();
    const w = new Worker(new URL('./press.ts', import.meta.url), { type: 'module' }),
      stop = () => {
        w.terminate();
        no(signal.reason);
      };
    signal.addEventListener('abort', stop, { once: true });
    const end = () => {
      signal.removeEventListener('abort', stop);
      w.terminate();
    };
    w.onmessage = (e: MessageEvent<Cut>) => {
      end();
      ok(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault();
      end();
      no(new Error('press'));
    };
    w.postMessage({ L, R }, [L.buffer, R.buffer] as ArrayBuffer[]);
  });
}

export async function pressFile(pcm: Pcm, title: string, signal: AbortSignal): Promise<Disc> {
  return { cut: await press(pcm, signal), title, by: '', mono: false };
}

export const toneDisc = (id: ToneId): Disc => ({
  cut: cutTone(Number(id)),
  title: `${Number(id) / 1000} kHz`,
  by: '試験用の音',
  mono: true,
});

export const isTrack = (id: SourceId): id is TrackId => TRACKS.some((t) => t.id === id);

export async function trackDisc(base: string, id: TrackId, signal: AbortSignal): Promise<Disc> {
  const r = await fetch(musicUrl(base, id), { signal });
  if (!r.ok) throw new Error(String(r.status));
  const b = await new OfflineAudioContext(2, 1, FS).decodeAudioData(await r.arrayBuffer()),
    t = trackOf(id),
    cut = await press(pcmOf(b), signal);
  return { cut, title: t.title, by: t.by, mono: b.numberOfChannels < 2 };
}
