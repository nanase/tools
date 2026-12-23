/** 景色のテクスチャを描く小さな道具。画素の配列へ直接描き、ミップマップの組にする。DOM に依存しない */
import { lcgAnsiC31Step } from '@lib/num/rng';
import { mipChain } from '../filter';

export type RGB = readonly [number, number, number];
type Ink = RGB | ((x: number, y: number) => RGB | null);

/** 決まった乱数（0〜1） */
export function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = lcgAnsiC31Step(s);
    return (s % 1000) / 1000;
  };
}

/** 画素に散らす粒の明るさ（−0.5〜0.5）の表。1 画素ごとに乱数を引かず、順に読む */
const GRAIN = 8191;
const grains = (() => {
  const r = rng(2027);
  return Float32Array.from({ length: GRAIN }, () => r() - 0.5);
})();

export class Pix {
  readonly d: Uint8ClampedArray;
  private readonly r: () => number;
  private g = 0;
  /** grain は画素ごとに散らす明るさの幅 */
  constructor(
    readonly n: number,
    seed = 1,
    readonly grain = 8,
  ) {
    this.d = new Uint8ClampedArray(n * n * 4);
    this.r = rng(seed);
    this.g = (seed * 977) % GRAIN;
  }
  rnd(a = 0, b = 1): number {
    return a + (b - a) * this.r();
  }
  dot(x: number, y: number, c: Ink): void {
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return;
    const k = typeof c === 'function' ? c(x, y) : c;
    if (k) this.put((y * this.n + x) * 4, k);
  }
  private put(i: number, k: RGB): void {
    this.g = this.g + 1 < GRAIN ? this.g + 1 : 0;
    const g = grains[this.g] * this.grain,
      d = this.d;
    d[i] = k[0] + g;
    d[i + 1] = k[1] + g;
    d[i + 2] = k[2] + g;
    d[i + 3] = 255;
  }
  rect(x: number, y: number, w: number, h: number, c: Ink): this {
    for (let j = Math.max(0, Math.round(y)); j < Math.min(this.n, Math.round(y + h)); j++)
      for (let i = Math.max(0, Math.round(x)); i < Math.min(this.n, Math.round(x + w)); i++) this.dot(i, j, c);
    return this;
  }
  fill(c: Ink): this {
    return this.rect(0, 0, this.n, this.n, c);
  }
  oval(cx: number, cy: number, rx: number, ry: number, c: Ink): this {
    for (let j = Math.floor(cy - ry); j <= cy + ry; j++)
      for (let i = Math.floor(cx - rx); i <= cx + rx; i++)
        if (((i + 0.5 - cx) / rx) ** 2 + ((j + 0.5 - cy) / ry) ** 2 <= 1) this.dot(i, j, c);
    return this;
  }
  /** 太さ w の線 */
  line(x0: number, y0: number, x1: number, y1: number, w: number, c: Ink): this {
    const L = Math.hypot(x1 - x0, y1 - y0) || 1,
      r = w / 2;
    for (let j = Math.floor(Math.min(y0, y1) - r); j <= Math.max(y0, y1) + r; j++)
      for (let i = Math.floor(Math.min(x0, x1) - r); i <= Math.max(x0, x1) + r; i++) {
        const px = i + 0.5 - x0,
          py = j + 0.5 - y0,
          t = Math.max(0, Math.min(L, (px * (x1 - x0) + py * (y1 - y0)) / L)),
          dx = px - (t * (x1 - x0)) / L,
          dy = py - (t * (y1 - y0)) / L;
        if (dx * dx + dy * dy <= r * r) this.dot(i, j, c);
      }
    return this;
  }
  /** 多角形（凹んでいてもよい） */
  poly(p: readonly (readonly [number, number])[], c: Ink): this {
    const ys = p.map((q) => q[1]);
    for (let j = Math.max(0, Math.floor(Math.min(...ys))); j < Math.min(this.n, Math.ceil(Math.max(...ys))); j++) {
      const xs: number[] = [],
        y = j + 0.5;
      for (let i = 0; i < p.length; i++) {
        const a = p[i],
          b = p[(i + 1) % p.length];
        if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let i = Math.round(xs[k]); i < Math.round(xs[k + 1]); i++) this.dot(i, j, c);
    }
    return this;
  }
  /** ミップマップの組。透明な所には近くの色を入れ、混ぜたときに縁が黒ずまないようにする */
  levels(): Uint8ClampedArray[] {
    const L = mipChain(this.d, this.n, true);
    for (let l = L.length - 2; l >= 0; l--) {
      const s = this.n >> l,
        q = L[l],
        up = L[l + 1];
      for (let y = 0; y < s; y++)
        for (let x = 0; x < s; x++) {
          const i = (y * s + x) * 4;
          if (q[i + 3]) continue;
          const j = ((y >> 1) * (s >> 1) + (x >> 1)) * 4;
          q[i] = up[j];
          q[i + 1] = up[j + 1];
          q[i + 2] = up[j + 2];
        }
    }
    return L;
  }
}

/** 明るさを変えた色 */
export const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
