/**
 * 絵の画素を、信号の材料（明るさと色の 2 成分）に変えて持つ。
 * 静止画は信号のサンプルと同じ細かさで、動く映像は 480 × 242 の 1 フィールドずつを縮めて持つ
 */
import { PH, type Picture, PW } from './ntsc';

type Px = Uint8ClampedArray;
/** I・Q の軸は、U・V の軸を 33° 回したもの */
const C33 = Math.cos((33 * Math.PI) / 180);
const S33 = Math.sin((33 * Math.PI) / 180);

/** 左右対称のフィルタを、端の値を延ばしてかける。k は真ん中から外への係数 */
function filter(a: Float32Array, k: readonly number[], o: Float32Array): void {
  const n = a.length;
  const r = k.length - 1;
  for (let x = 0; x < n; x++) {
    let s = k[0] * a[x];
    for (let j = 1; j <= r; j++) s += k[j] * (a[x < j ? 0 : x - j] + a[x + j >= n ? n - 1 : x + j]);
    o[x] = s;
  }
}
/** 係数の合計を 1 にする */
function norm(k: number[]): number[] {
  const t = k[0] + 2 * k.slice(1).reduce((a, b) => a + b, 0);
  return k.map((v) => v / t);
}
const gauss = (s: number): number[] =>
  norm(Array.from({ length: Math.ceil(3 * s) + 1 }, (_, i) => Math.exp((-i * i) / (2 * s * s))));
/** 明るさの帯域 4.2 MHz のローパスフィルタ（窓付き sinc）。1 サンプルは副搬送波の 1/4 周期 */
const LUMA = norm(
  Array.from({ length: 10 }, (_, i) => {
    const f = 4.2 / 14.318;
    return (i ? Math.sin(2 * Math.PI * f * i) / (Math.PI * i) : 2 * f) * (0.54 + 0.46 * Math.cos((Math.PI * i) / 9));
  }),
);
/** 色の帯域。I はおよそ 1.3 MHz、Q はおよそ 0.5 MHz。サンプルの細かさ n（PW が信号と同じ）に合わせる */
const chromaOf = (n: number): readonly [number[], number[]] => [gauss((1.5 * n) / PW), gauss((5.3 * n) / PW)];

/** 横 n 個の 1 行の画素（px の at 番目から）を、明るさ y と色 u・v にする */
class RowReader {
  private readonly i: Float32Array;
  private readonly q: Float32Array;
  private readonly fi: Float32Array;
  private readonly fq: Float32Array;
  private readonly k: readonly [number[], number[]];
  constructor(private readonly n: number) {
    [this.i, this.q, this.fi, this.fq] = Array.from({ length: 4 }, () => new Float32Array(n)) as [
      Float32Array,
      Float32Array,
      Float32Array,
      Float32Array,
    ];
    this.k = chromaOf(n);
  }
  read(px: Px, at: number, y: Float32Array, u: Float32Array, v: Float32Array): void {
    const { n, i, q, fi, fq, k } = this;
    for (let x = 0; x < n; x++) {
      const p = at + x * 4;
      const R = px[p] / 255;
      const B = px[p + 2] / 255;
      const Y = 0.299 * R + (0.587 * px[p + 1]) / 255 + 0.114 * B;
      const U = 0.493 * (B - Y);
      const V = 0.877 * (R - Y);
      y[x] = Y;
      i[x] = V * C33 - U * S33;
      q[x] = V * S33 + U * C33;
    }
    filter(i, k[0], fi);
    filter(q, k[1], fq);
    for (let x = 0; x < n; x++) {
      u[x] = fq[x] * C33 - fi[x] * S33;
      v[x] = fq[x] * S33 + fi[x] * C33;
    }
  }
}

/** 静止画（PW × PH の画素） */
export function stillPicture(px: Px): Picture {
  const rd = new RowReader(PW);
  const raw = new Float32Array(PW);
  const rows = Array.from({ length: PH }, (_, r) => {
    const o = [0, 1, 2].map(() => new Float32Array(PW)) as [Float32Array, Float32Array, Float32Array];
    rd.read(px, r * PW * 4, raw, o[1], o[2]);
    filter(raw, LUMA, o[0]);
    return o;
  });
  return {
    fields: 2,
    row(f, r, y, u, v) {
      const [a, b, c] = rows[Math.min(PH - 1, 2 * r + (f & 1))];
      y.set(a);
      u.set(b);
      v.set(c);
    },
  };
}

/** 動く映像の 1 フィールドの大きさ */
export const VW = 480;
export const VR = 242;
const HALF = VW / 2;
/** 色の成分を 1 バイトに入れる倍率 */
const Q8 = 127 / 0.65;

/** 動く映像。読み込んだフィールドを足していく */
export class Clip implements Picture {
  private readonly data: { y: Uint8Array; u: Int8Array; v: Int8Array }[] = [];
  private readonly rd = new RowReader(VW);
  private readonly t = Array.from({ length: 3 }, () => new Float32Array(VW));

  /** 使えるフィールドの数。いつも偶数にする */
  get fields(): number {
    return this.data.length & ~1;
  }
  /** VW × VR の画素を 1 フィールドとして足す */
  add(px: Px): void {
    const y = new Uint8Array(VW * VR);
    const u = new Int8Array(HALF * VR);
    const v = new Int8Array(HALF * VR);
    const [ty, tu, tv] = this.t;
    for (let r = 0; r < VR; r++) {
      this.rd.read(px, r * VW * 4, ty, tu, tv);
      for (let x = 0; x < VW; x++) y[r * VW + x] = Math.round(ty[x] * 255);
      for (let x = 0; x < HALF; x++) {
        u[r * HALF + x] = Math.round((tu[2 * x] + tu[2 * x + 1]) * 0.5 * Q8);
        v[r * HALF + x] = Math.round((tv[2 * x] + tv[2 * x + 1]) * 0.5 * Q8);
      }
    }
    this.data.push({ y, u, v });
  }
  row(f: number, r: number, y: Float32Array, u: Float32Array, v: Float32Array): void {
    const d = this.data[f];
    if (!d) return;
    const a = r * VW;
    const c = r * HALF;
    for (let x = 0; x < PW; x++) {
      /* 480 個のサンプルは 1 秒 910 万個で、帯域 4.2 MHz をちょうど表せる。間は直線でつなぐ */
      const t = ((x + 0.5) * VW) / PW - 0.5;
      const i = t < 0 ? 0 : t | 0;
      const g = t < 0 ? 0 : t - i;
      const p = d.y[a + i];
      y[x] = (p + (d.y[a + Math.min(VW - 1, i + 1)] - p) * g) / 255;
      const w = Math.max(0, t / 2 - 0.25);
      const j = w | 0;
      const h = w - j;
      const j1 = c + Math.min(HALF - 1, j + 1);
      u[x] = (d.u[c + j] * (1 - h) + d.u[j1] * h) / Q8;
      v[x] = (d.v[c + j] * (1 - h) + d.v[j1] * h) / Q8;
    }
  }
}
