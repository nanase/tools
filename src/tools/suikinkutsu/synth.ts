/** 泡の音でかめの固有振動をたたいて、穴から出る音を作る（ワークレットと検査で共通） */
export interface Tuning {
  f: Float64Array;
  d: Float64Array;
  /** 水面の中央と穴での強さの積 */
  g: Float64Array;
}
interface Ring {
  t: number;
  w: number;
  k: number;
  a: number;
}
interface Bank {
  a1: Float64Array;
  a2: Float64Array;
  b: Float64Array;
  y1: Float64Array;
  y2: Float64Array;
  n: number;
}
/** 切り替える前の響きを消すのにかける時間 [s] */
const FADE_S = 0.25;
/** 大きさの目盛り。内径 36 cm・深さ 45 cm のかめで、1 滴の山がおよそ 0.2 になるように決めた */
const SCALE = 2.6e3;
export class Synth {
  private bank: Bank | null = null;
  /** 切り替える前の響きと、消し終わるまでのサンプル数 */
  private old: { b: Bank; left: number }[] = [];
  private readonly fade: number;
  private rings: Ring[] = [];
  private last = 0;
  constructor(private readonly fs: number) {
    this.fade = Math.round(fs * FADE_S);
  }
  tune(m: Tuning): void {
    const n = m.f.length,
      b: Bank = {
        a1: new Float64Array(n),
        a2: new Float64Array(n),
        b: new Float64Array(n),
        y1: new Float64Array(n),
        y2: new Float64Array(n),
        n,
      };
    for (let i = 0; i < n; i++) {
      const w = (2 * Math.PI * m.f[i]) / this.fs,
        e = Math.exp(-m.d[i] / this.fs);
      b.a1[i] = 2 * e * Math.cos(w);
      b.a2[i] = -e * e;
      b.b[i] = (SCALE * m.g[i] * e * Math.sin(w)) / (2 * Math.PI * m.f[i] * this.fs);
    }
    /* 続けて切り替えても、鳴っている響きはそれぞれ最後まで消す */
    if (this.bank?.y1.some((y) => y !== 0)) this.old.push({ b: this.bank, left: this.fade });
    this.bank = b;
  }
  /** 今すぐ泡を鳴らす */
  strike(f: number, k: number, a: number): void {
    this.rings.push({ t: 0, w: (2 * Math.PI * f) / this.fs, k: k / this.fs, a });
  }
  quiet(): void {
    this.rings = [];
    this.bank?.y1.fill(0);
    this.bank?.y2.fill(0);
    this.old = [];
  }
  private run(b: Bank, s: number): number {
    const { a1, a2, b: g, y1, y2, n } = b;
    let o = 0;
    for (let i = 0; i < n; i++) {
      const y = a1[i] * y1[i] + a2[i] * y2[i] + g[i] * s;
      y2[i] = y1[i];
      y1[i] = y;
      o += y;
    }
    return o;
  }
  next(): number {
    let s = 0;
    const { rings } = this;
    for (let i = rings.length - 1; i >= 0; i--) {
      const q = rings[i],
        x = q.k * q.t;
      /* 泡は水面へ近づくほど少し高くなる */
      s += q.a * Math.exp(-x) * Math.sin(q.w * q.t * (1 + 0.012 * x));
      if (++q.t * q.k > 9) rings.splice(i, 1);
    }
    let o = this.bank ? this.run(this.bank, this.last) : 0;
    for (const q of this.old) o += this.run(q.b, 0) * (q.left-- / this.fade) ** 2;
    if (this.old[0]?.left <= 0) this.old.shift();
    this.last = s;
    return o;
  }
}
