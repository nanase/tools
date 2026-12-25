/** WAV（RIFF）の入れ物。ヘッダの値をそのまま信じて読む（壊れた値で音がどう変わるかを見せるため） */
export interface WavHead {
  tag: number;
  ch: number;
  fs: number;
  align: number;
  bits: number;
}
/** data チャンクの中身が始まる位置。PCM は 44、ADPCM は fmt の追加 4 バイトの分だけ後ろ */
export const DATA_AT = { 1: 44, 17: 48 } as const;
export function wrap(h: WavHead, body: Uint8Array, perBlock = 0): Uint8Array {
  const ext = h.tag === 17 ? 4 : 0,
    at = 44 + ext,
    b = new Uint8Array(at + body.length),
    v = new DataView(b.buffer),
    s = (o: number, t: string) => {
      for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i);
    };
  s(0, 'RIFF');
  v.setUint32(4, b.length - 8, true);
  s(8, 'WAVEfmt ');
  v.setUint32(16, 16 + ext, true);
  v.setUint16(20, h.tag, true);
  v.setUint16(22, h.ch, true);
  v.setUint32(24, h.fs, true);
  v.setUint32(28, h.tag === 17 ? Math.round((h.fs * h.align) / perBlock) : h.fs * h.align, true);
  v.setUint16(32, h.align, true);
  v.setUint16(34, h.bits, true);
  if (ext) {
    v.setUint16(36, 2, true);
    v.setUint16(38, perBlock, true);
  }
  s(at - 8, 'data');
  v.setUint32(at - 4, body.length, true);
  b.set(body, at);
  return b;
}
/** 決まった位置の値だけを読む。長さの値は使わず、ファイルの終わりまでを音とみなす */
export function head(b: Uint8Array): WavHead {
  const g = (o: number, n: number) => {
    let v = 0;
    for (let i = n - 1; i >= 0; i--) v = v * 256 + (b[o + i] ?? 0);
    return v;
  };
  return { tag: g(20, 2), ch: g(22, 2), fs: g(24, 4), align: g(32, 2), bits: g(34, 2) };
}
