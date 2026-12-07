/** 伸びるバイト列。PNG と JPEG の書き手と、Deflate を戻す側の出力が使う */

/**
 * buf の n バイトの後に k バイトを書ける配列を返す。足りれば buf をそのまま返し、
 * 足りなければ 2 倍ずつ広げた配列へ n バイトを写して返す
 */
export function grow<B extends ArrayBufferLike>(buf: Uint8Array<B>, n: number, k: number): Uint8Array<B | ArrayBuffer> {
  if (n + k <= buf.length) return buf;
  let m = buf.length * 2;
  while (m < n + k) m *= 2;
  const b = new Uint8Array(m);
  b.set(buf.subarray(0, n));
  return b;
}
