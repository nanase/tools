/**
 * PNG の読み書き（scripts/shot-diff.ts・og-pages.ts が使う）。読めるのは Chrome のスクリーンショットの形だけ:
 * 8 bit の RGB か RGBA、インターレースなし。画素は RGBA の 4 バイトずつに広げる
 */
import { crc32, deflateSync, inflateSync } from 'node:zlib';

export interface Image {
  width: number;
  height: number;
  /** RGBA。左上から行ごと */
  data: Uint8Array;
}

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG を読む。読めない形なら例外 */
export function decodePng(buf: Buffer): Image {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('PNG ではありません');
  let width = 0,
    height = 0,
    channels = 0;
  const idat: Buffer[] = [];
  for (let at = 8; at < buf.length; ) {
    const len = buf.readUInt32BE(at),
      type = buf.toString('latin1', at + 4, at + 8),
      body = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const depth = body[8],
        color = body[9],
        interlace = body[12];
      if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0)
        throw new Error(`読めない PNG の形です（深さ ${depth}・色 ${color}・インターレース ${interlace}）`);
      channels = color === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (!channels) throw new Error('PNG に IHDR がありません');
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const data = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride),
    cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const at = y * (stride + 1),
      filter = raw[at] as number;
    for (let i = 0; i < stride; i++) {
      const x = raw[at + 1 + i] as number,
        a = i >= channels ? (cur[i - channels] as number) : 0,
        b = prev[i] as number,
        c = i >= channels ? (prev[i - channels] as number) : 0;
      let v: number;
      if (filter === 0) v = x;
      else if (filter === 1) v = x + a;
      else if (filter === 2) v = x + b;
      else if (filter === 3) v = x + ((a + b) >> 1);
      else if (filter === 4) {
        const p = a + b - c,
          pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      } else throw new Error(`読めない PNG のフィルタです（${filter}）`);
      cur[i] = v & 0xff;
    }
    for (let px = 0; px < width; px++) {
      const o = (y * width + px) * 4,
        s = px * channels;
      data[o] = cur[s] as number;
      data[o + 1] = cur[s + 1] as number;
      data[o + 2] = cur[s + 2] as number;
      data[o + 3] = channels === 4 ? (cur[s + 3] as number) : 255;
    }
    [prev, cur] = [cur, prev];
  }
  return { width, height, data };
}

function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
  return Buffer.concat([head, body, crc]);
}

/** RGBA の PNG を書く。行のフィルタは使わない（差の画像は小さいので、縮み方より速さを取る） */
export function encodePng(img: Image): Buffer {
  const { width, height, data } = img;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 画像の一部を切り出す。はみ出した所は透明にする */
export function crop(img: Image, x: number, y: number, w: number, h: number): Image {
  const data = new Uint8Array(w * h * 4);
  for (let r = 0; r < h; r++) {
    const sy = y + r;
    if (sy < 0 || sy >= img.height) continue;
    const x0 = Math.max(0, x),
      x1 = Math.min(img.width, x + w);
    if (x1 <= x0) continue;
    data.set(img.data.subarray((sy * img.width + x0) * 4, (sy * img.width + x1) * 4), (r * w + (x0 - x)) * 4);
  }
  return { width: w, height: h, data };
}
