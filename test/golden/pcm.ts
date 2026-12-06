/**
 * 音の出力を固定するテストの補助。PCM をそのままのビット列でハッシュにする。
 *
 * 量子化はしない。V8 の Math.sin・Math.exp などは OS の数学ライブラリを使わずに自前で計算するので、
 * 同じ版の Node なら Windows と Linux で同じビット列になる（CI の Linux と手元の Windows で一致を確かめた）。
 * 量子化しても、丸めの境目に近い標本は 1 ビットの違いで反対へ転ぶので、揺れはなくならない。
 *
 * Node の版を上げると、V8 の計算が変わってハッシュが変わることがある（Node 22 では 5 件が変わる）。
 * そのときは、音のコードを変えていないコミットで版だけを上げ、変わったハッシュを書き換える
 */
import { createHash } from 'node:crypto';

type Pcm = Float32Array | Float64Array;

/** チャンネルを順につないだビット列の SHA-256 の先頭 16 桁 */
export function pcmHash(...ch: Pcm[]): string {
  const h = createHash('sha256');
  for (const c of ch) h.update(new Uint8Array(c.buffer, c.byteOffset, c.byteLength));
  return h.digest('hex').slice(0, 16);
}

/** 文字列（JSON など）の SHA-256 の先頭 16 桁 */
export const textHash = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16);

/** 実効値。音が出ていない筋書きを固定してしまわないよう、ハッシュと一緒に確かめる */
export function rms(y: Pcm): number {
  let s = 0;
  for (const v of y) s += v * v;
  return Math.sqrt(s / y.length);
}
