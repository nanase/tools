/**
 * WAV と FLAC の見出しから標本化周波数を読む。ほかの形式と、読めないときは 0。
 * decodeAudioData は出力の周波数へ変えてから返すので、元の周波数はファイルから読むしかない
 */
export function fileRate(d: ArrayBuffer): number {
  const v = new DataView(d),
    n = d.byteLength,
    tag = (i: number) => String.fromCharCode(...new Uint8Array(d, i, 4));
  if (n < 22) return 0;
  /* fLaC のマーク（4）・ブロックのヘッダ（4）・ブロックの大きさなど（10）の後に、20 ビットで入っている */
  if (tag(0) === 'fLaC') return v.getUint32(18) >>> 12;
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return 0;
  for (let i = 12; i + 16 <= n; ) {
    if (tag(i) === 'fmt ') return v.getUint32(i + 12, true);
    const size = v.getUint32(i + 4, true);
    i += 8 + size + (size & 1);
  }
  return 0;
}
