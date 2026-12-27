/** 音声を 3 形式のファイルにする・音に戻す。音の時刻とファイルのバイトの対応もここに置く */
import { encode } from '@lib/mp3/encoder';
import { BLOCK, decodeIma, encodeIma, PER_BLOCK } from './ima';
import { DELAY, decodeMp3, FRAME } from './mp3dec';
import { DATA_AT, head, wrap } from './wav';

export const FS = 44100;
export type Fmt = 'pcm' | 'adpcm' | 'mp3';
export const FMTS: readonly Fmt[] = ['pcm', 'adpcm', 'mp3'];
export const NAME: Readonly<Record<Fmt, string>> = { pcm: 'PCM', adpcm: 'ADPCM', mp3: 'MP3' };
const KBPS = 64;

/** 区切り: バイトの範囲と、そこに入っている音の範囲 [サンプル] */
export interface Unit {
  b0: number;
  b1: number;
  t0: number;
  t1: number;
}
export interface Src {
  fmt: Fmt;
  bytes: Uint8Array;
  /** 音のデータの始まり */
  at: number;
  /** ADPCM はブロック、MP3 はフレーム。区切りのない PCM では空 */
  units: Unit[];
  /** 壊す前のファイルを戻した音 */
  clean: Float32Array;
}

export function make(fmt: Fmt, x: Float32Array): Src {
  const s = Int16Array.from(x, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)))),
    units: Unit[] = [];
  let bytes: Uint8Array,
    at = 0;
  if (fmt === 'pcm') {
    at = DATA_AT[1];
    bytes = wrap({ tag: 1, ch: 1, fs: FS, align: 2, bits: 16 }, new Uint8Array(s.buffer));
  } else if (fmt === 'adpcm') {
    at = DATA_AT[17];
    bytes = wrap({ tag: 17, ch: 1, fs: FS, align: BLOCK, bits: 4 }, encodeIma(s), PER_BLOCK);
    for (let k = 0; at + k * BLOCK < bytes.length; k++)
      units.push({ b0: at + k * BLOCK, b1: at + (k + 1) * BLOCK, t0: k * PER_BLOCK, t1: (k + 1) * PER_BLOCK });
  } else {
    bytes = encode([x], { kbps: KBPS }).bytes;
    for (const f of decodeMp3(bytes).frames)
      units.push({ b0: f.at, b1: f.at + f.size, t0: f.out - DELAY, t1: f.out - DELAY + FRAME });
  }
  return { fmt, bytes, at, units, clean: play(fmt, bytes) };
}

export type Srcs = Record<Fmt, Src>;
export const makeAll = (x: Float32Array): Srcs => ({
  pcm: make('pcm', x),
  adpcm: make('adpcm', x),
  mp3: make('mp3', x),
});

/** ファイルを復号して音にする。WAV はヘッダの値をそのまま使って読む。どの速さのファイルも 44.1 kHz のサンプルにして返す */
export function play(fmt: Fmt, b: Uint8Array): Float32Array {
  if (fmt === 'mp3') return decodeMp3(b).y.slice(DELAY);
  const at = DATA_AT[fmt === 'pcm' ? 1 : 17],
    { fs } = head(b);
  let y: Float32Array;
  if (fmt === 'pcm') {
    y = new Float32Array(Math.max(0, (b.length - at) >> 1));
    for (let i = 0; i < y.length; i++) y[i] = (((b[at + i * 2] | (b[at + i * 2 + 1] << 8)) << 16) >> 16) / 32768;
  } else y = Float32Array.from(decodeIma(b, at), (v) => v / 32768);
  if (fs === FS || fs < 1000) return y;
  const k = fs / FS,
    z = new Float32Array(Math.floor(y.length / k));
  for (let i = 0; i < z.length; i++) {
    const p = i * k,
      j = Math.floor(p),
      a = y[j];
    z[i] = a + ((y[j + 1] ?? a) - a) * (p - j);
  }
  return z;
}

/** 音の時刻 t [サンプル] のデータがあるバイト。ブロックとフレームの中は、時間で割り振る */
export function byteAt({ units, fmt, at, clean }: Src, t: number): number {
  if (fmt === 'pcm') return at + 2 * Math.max(0, Math.min(clean.length - 1, Math.floor(t)));
  const k = Math.floor(fmt === 'adpcm' ? t / PER_BLOCK : (t + DELAY) / FRAME),
    u = units[Math.max(0, Math.min(units.length - 1, k))];
  /* 区切りの先頭にある値（ADPCM のブロックの 4 バイト、MP3 のヘッダとサイド情報の 21 バイト）は、時間に割り振らない */
  const skip = fmt === 'adpcm' ? 4 : 21,
    f = Math.max(0, Math.min(0.999, (t - u.t0) / (u.t1 - u.t0)));
  return Math.min(u.b1 - 1, u.b0 + skip + Math.floor(f * (u.b1 - u.b0 - skip)));
}
