/** 圧縮と復元をメインスレッドの外で行う。復元は、書いたデータだけから行う */
import { decode, type Encoded, encode, type Method } from './codec';
import { FS, type SoundId, sound } from './sounds';

export interface Job {
  id: number;
  src: SoundId | 'file';
  file?: Int32Array[];
  gain: number;
  block: number;
  method: Method;
  /** 大きさだけを返す */
  only?: boolean;
}
export interface Out {
  id: number;
  src: Job['src'];
  /** WAV と FLAC の大きさ [byte]。WAV は見出しの 44 バイトを含む */
  wav: number;
  flac: number;
  ch?: Int32Array[];
  enc?: Encoded;
  dec?: Int32Array[];
  /** 元と違う標本の数 */
  miss?: number;
  err?: string;
}
self.onmessage = async (e: MessageEvent<Job>) => {
  const j = e.data,
    post = (m: Out) => (self as unknown as Worker).postMessage(m);
  try {
    let ch = j.src === 'file' ? (j.file ?? []) : await sound(j.src);
    if (j.gain !== 1) ch = ch.map((c) => c.map((v) => Math.round(v * j.gain)));
    const enc = encode(ch, { fs: FS, block: j.block, method: j.method, pair: true }),
      size = { id: j.id, src: j.src, wav: 44 + ch.length * ch[0].length * 2, flac: enc.bytes.length };
    if (j.only) return post(size);
    const dec = decode(enc.bytes).ch;
    let miss = 0;
    ch.forEach((c, k) => {
      for (let i = 0; i < c.length; i++) if (c[i] !== dec[k][i]) miss++;
    });
    post({ ...size, ch, enc, dec, miss });
  } catch (x) {
    post({ id: j.id, src: j.src, wav: 0, flac: 0, err: String(x) });
  }
};
