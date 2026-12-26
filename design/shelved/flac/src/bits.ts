/** ビット列の書き込みと読み取り・CRC・MD5。桁の並びは上の桁から（RFC 9639 の 5） */

export class BitWriter {
  private buf = new Uint8Array(1 << 16);
  private cur = 0;
  private n = 0;
  /** 書き終えたバイト数 */
  len = 0;

  /** 今までに書いたビット数 */
  get bits(): number {
    return this.len * 8 + this.n;
  }
  private push(b: number): void {
    if (this.len === this.buf.length) {
      const a = new Uint8Array(this.buf.length * 2);
      a.set(this.buf);
      this.buf = a;
    }
    this.buf[this.len++] = b;
  }
  /** v の下の n 桁（0〜32）を書く。負の値は 2 の補数になる */
  put(v: number, n: number): void {
    for (let left = n; left > 0; ) {
      const k = Math.min(8 - this.n, left);
      left -= k;
      this.cur = (this.cur << k) | ((v >>> left) & ((1 << k) - 1));
      this.n += k;
      if (this.n === 8) {
        this.push(this.cur);
        this.cur = 0;
        this.n = 0;
      }
    }
  }
  /** 0 を q 個と、終わりの 1 */
  unary(q: number): void {
    let k = q;
    while (k >= 24) {
      this.put(0, 24);
      k -= 24;
    }
    this.put(1, k + 1);
  }
  /** バイトの境まで 0 で埋める */
  align(): void {
    if (this.n) this.put(0, 8 - this.n);
  }
  bytes(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
  view(from: number): Uint8Array {
    return this.buf.subarray(from, this.len);
  }
}

export class BitReader {
  /** 読む位置 [bit] */
  pos: number;
  constructor(
    readonly buf: Uint8Array,
    byte = 0,
  ) {
    this.pos = byte * 8;
  }
  /** n 桁（0〜32）を符号なしで読む */
  get(n: number): number {
    let v = 0;
    for (let left = n; left > 0; ) {
      const at = this.pos >> 3,
        off = this.pos & 7,
        k = Math.min(8 - off, left);
      if (at >= this.buf.length) throw new Error('データが途中で終わっています');
      v = v * 2 ** k + ((this.buf[at] >> (8 - off - k)) & ((1 << k) - 1));
      this.pos += k;
      left -= k;
    }
    return v;
  }
  /** n 桁を 2 の補数で読む */
  signed(n: number): number {
    if (!n) return 0;
    const v = this.get(n);
    return v >= 2 ** (n - 1) ? v - 2 ** n : v;
  }
  /** 1 が出るまでの 0 の数 */
  unary(): number {
    let q = 0;
    while (!this.get(1)) q++;
    return q;
  }
  align(): void {
    this.pos = (this.pos + 7) & ~7;
  }
}

const table = (poly: number, bits: 8 | 16): Uint16Array =>
  Uint16Array.from({ length: 256 }, (_, i) => {
    const top = 1 << (bits - 1),
      mask = (1 << bits) - 1;
    let c = i << (bits - 8);
    for (let k = 0; k < 8; k++) c = c & top ? ((c << 1) ^ poly) & mask : (c << 1) & mask;
    return c;
  });
const T8 = table(0x07, 8),
  T16 = table(0x8005, 16);
/** フレームの見出しの検査値（RFC 9639 の 9.1.8） */
export const crc8 = (b: Uint8Array): number => b.reduce((c, v) => T8[c ^ v], 0);
/** フレーム全体の検査値（RFC 9639 の 9.3） */
export const crc16 = (b: Uint8Array): number => {
  let c = 0;
  for (let i = 0; i < b.length; i++) c = ((c << 8) & 0xffff) ^ T16[(c >> 8) ^ b[i]];
  return c;
};

/** MD5（RFC 1321） */
export function md5(msg: Uint8Array): Uint8Array {
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21],
    K = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0),
    n = (((msg.length + 8) >> 6) + 1) << 6,
    b = new Uint8Array(n);
  b.set(msg);
  b[msg.length] = 0x80;
  const dv = new DataView(b.buffer);
  dv.setUint32(n - 8, (msg.length * 8) >>> 0, true);
  dv.setUint32(n - 4, Math.floor(msg.length / 2 ** 29), true);
  let a0 = 0x67452301,
    b0 = 0xefcdab89 | 0,
    c0 = 0x98badcfe | 0,
    d0 = 0x10325476;
  const M = new Int32Array(16);
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) M[i] = dv.getInt32(o + i * 4, true);
    let A = a0,
      B = b0,
      C = c0,
      D = d0;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      let F: number, g: number;
      if (r === 0) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (r === 1) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) & 15;
      } else if (r === 2) {
        F = B ^ C ^ D;
        g = (3 * i + 5) & 15;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) & 15;
      }
      F = (F + A + K[i] + M[g]) | 0;
      A = D;
      D = C;
      C = B;
      const s = S[r * 4 + (i & 3)];
      B = (B + ((F << s) | (F >>> (32 - s)))) | 0;
    }
    a0 = (a0 + A) | 0;
    b0 = (b0 + B) | 0;
    c0 = (c0 + C) | 0;
    d0 = (d0 + D) | 0;
  }
  const out = new Uint8Array(16),
    ov = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => {
    ov.setInt32(i * 4, v, true);
  });
  return out;
}
