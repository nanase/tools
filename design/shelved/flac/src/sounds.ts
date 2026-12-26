/** 見本の音。録音の 4 つは、FM ラジオのページの音源から 4 秒を切り出したもの */
import { type MusicName, makeMusic } from '@lib/audio/sample-music';
import { mulberry32 } from '@lib/num/rng';
import { decode } from './codec';

export const FS = 44100;
export const DUR = 4;
export const SOUNDS = [
  ['voice', '朗読', 'モノラル'],
  ['piano', 'ピアノ', 'ステレオ'],
  ['jazz', 'ビッグバンド', 'ステレオ'],
  ['techno', '電子音楽', 'ステレオ'],
  ['drums', '打楽器', 'モノラルの合成音'],
  ['pad', '持続音', '倍音の多い和音。モノラルの合成音'],
  ['pluck', 'はじいた弦', 'モノラルの合成音'],
  ['sine', '正弦波', '440 Hz。モノラル'],
  ['quiet', '小さなピアノ', '音量を 1/32 にしたピアノ'],
  ['dual', '左右が同じ音', 'ピアノの左の音を、左右の両方に入れたもの'],
  ['noise', 'ホワイトノイズ', 'でたらめな値の並び。モノラル'],
] as const;
/** 試聴のときだけ小さくする倍率。ノイズは最大の大きさで作るので、そのままでは耳に痛い */
export const LISTEN: Readonly<Record<string, number>> = { noise: 0.2, sine: 0.6 };
export type SoundId = (typeof SOUNDS)[number][0];

const clip = {
  voice: () => import('./clips/voice'),
  piano: () => import('./clips/piano'),
  jazz: () => import('./clips/jazz'),
  techno: () => import('./clips/techno'),
};
async function recorded(k: keyof typeof clip): Promise<Int32Array[]> {
  const s = atob((await clip[k]()).default);
  return decode(Uint8Array.from(s, (c) => c.charCodeAt(0))).ch;
}
const to16 = (x: ArrayLike<number>, a = 32767): Int32Array =>
  Int32Array.from({ length: x.length }, (_, i) => Math.max(-32768, Math.min(32767, Math.round(x[i] * a))));

const seen = new Map<SoundId, Promise<Int32Array[]>>();
export function sound(id: SoundId): Promise<Int32Array[]> {
  let p = seen.get(id);
  if (!p) {
    p = make(id);
    seen.set(id, p);
  }
  return p;
}
async function make(id: SoundId): Promise<Int32Array[]> {
  const n = FS * DUR;
  if (id === 'quiet') return (await sound('piano')).map((c) => c.map((v) => Math.round(v / 32)));
  if (id === 'dual') {
    const [l] = await sound('piano');
    return [l, l.slice()];
  }
  if (id === 'sine') return [Int32Array.from({ length: n }, (_, i) => Math.round(16000 * Math.sin((2 * Math.PI * 440 * i) / FS)))];
  if (id === 'noise') {
    const r = mulberry32(5);
    return [Int32Array.from({ length: n }, () => Math.floor(r() * 65536) - 32768)];
  }
  if (id in clip) return recorded(id as keyof typeof clip);
  return makeMusic(id as MusicName, FS, DUR).map((c) => to16(c));
}
