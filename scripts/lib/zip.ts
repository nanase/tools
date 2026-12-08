/** zip と DBF（シェープファイルの属性）の読み出し */
import { inflateRawSync } from 'node:zlib';

/** 中央ディレクトリの順にファイルを返す。中身は read() を呼んだときに展開する。圧縮は無圧縮と deflate だけ扱う */
function* entries(buf: Uint8Array): Generator<{ name: string; read: () => Uint8Array }> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error('zip の終端が見つかりません');
  const td = new TextDecoder();
  let p = dv.getUint32(eocd + 16, true);
  for (let k = 0, n = dv.getUint16(eocd + 10, true); k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('zip の中央ディレクトリが壊れています');
    const method = dv.getUint16(p + 10, true),
      size = dv.getUint32(p + 20, true),
      nameLen = dv.getUint16(p + 28, true),
      local = dv.getUint32(p + 42, true);
    const name = td.decode(buf.subarray(p + 46, p + 46 + nameLen));
    const read = () => {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = buf.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return new Uint8Array(inflateRawSync(data));
      throw new Error(`${name}: zip の圧縮方式 ${method} は扱えません`);
    };
    yield { name, read };
    p += 46 + nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
}

const missing = (suffix: string) => new Error(`zip に ${suffix} がありません`);

/** zip の中のファイル（名前 → 中身）を全部展開する */
export function unzip(buf: Uint8Array): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  for (const f of entries(buf)) out.set(f.name, f.read());
  return out;
}

/** unzip の結果から、名前が suffix で終わるもの */
export function entry(zip: Map<string, Uint8Array>, suffix: string): Uint8Array {
  for (const [name, data] of zip) if (name.endsWith(suffix)) return data;
  throw missing(suffix);
}

/** 名前が suffix で終わるファイルだけを展開する */
export function unzipOne(buf: Uint8Array, suffix: string): Uint8Array {
  for (const f of entries(buf)) if (f.name.endsWith(suffix)) return f.read();
  throw missing(suffix);
}

/** DBF の行。文字は UTF-8、前後の空白は除く。trimNul を付けると末尾の NUL も除く */
export function dbf(buf: Uint8Array, opts: { trimNul?: boolean } = {}): Record<string, string>[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const count = dv.getUint32(4, true),
    headLen = dv.getUint16(8, true),
    recLen = dv.getUint16(10, true);
  const td = new TextDecoder();
  const fields: { name: string; off: number; len: number }[] = [];
  for (let p = 32, off = 1; buf[p] !== 0x0d; p += 32) {
    const raw = buf.subarray(p, p + 11),
      z = raw.indexOf(0);
    fields.push({ name: td.decode(z < 0 ? raw : raw.subarray(0, z)), off, len: buf[p + 16] });
    off += buf[p + 16];
  }
  const rows: Record<string, string>[] = [];
  for (let i = 0; i < count; i++) {
    const b = headLen + i * recLen;
    if (buf[b] === 0x2a) continue; // 削除済みの行
    const r: Record<string, string> = {};
    for (const f of fields) {
      let e = b + f.off + f.len;
      if (opts.trimNul) while (e > b + f.off && (buf[e - 1] === 0 || buf[e - 1] === 0x20)) e--;
      r[f.name] = td.decode(buf.subarray(b + f.off, e)).trim();
    }
    rows.push(r);
  }
  return rows;
}
