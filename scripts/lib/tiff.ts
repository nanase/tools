/** TIFF の最初の IFD の、SHORT と LONG のタグ（番号 → 値の列）。ほかの型のタグは読まない */
export function ifdTags(dv: DataView, le: boolean): Map<number, number[]> {
  const ifd = dv.getUint32(4, le);
  const tags = new Map<number, number[]>();
  for (let k = 0, n = dv.getUint16(ifd, le); k < n; k++) {
    const e = ifd + 2 + k * 12,
      tag = dv.getUint16(e, le),
      type = dv.getUint16(e + 2, le),
      count = dv.getUint32(e + 4, le);
    const size = type === 3 ? 2 : type === 4 ? 4 : 0;
    if (!size) continue;
    const p = size * count <= 4 ? e + 8 : dv.getUint32(e + 8, le);
    tags.set(
      tag,
      Array.from({ length: count }, (_, i) => (size === 2 ? dv.getUint16(p + i * 2, le) : dv.getUint32(p + i * 4, le))),
    );
  }
  return tags;
}
