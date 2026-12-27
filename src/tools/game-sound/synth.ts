/** 1 コマごとの値の表から音を作る。パルス波と三角波は倍音を制限した表を読み、折り返しを出さない */
import { CPU, DUTY, NOISE, R } from './chip';

const N = 2048,
  TOP = 512;
/** 表: [形][倍音の上限 2^m] */
export function makeTables(): Float32Array[][] {
  const seq = Array.from({ length: 32 }, (_, i) => (i < 16 ? 15 - i : i - 16) / 15);
  const coef = (s: number, k: number): [number, number] => {
    if (s < 3) return [(2 / (Math.PI * k)) * Math.sin(Math.PI * k * DUTY[s]), 0];
    let a = 0,
      b = 0;
    for (let i = 0; i < 32; i++) {
      a +=
        (seq[i] * (Math.sin((2 * Math.PI * k * (i + 1)) / 32) - Math.sin((2 * Math.PI * k * i) / 32))) / (Math.PI * k);
      b -=
        (seq[i] * (Math.cos((2 * Math.PI * k * (i + 1)) / 32) - Math.cos((2 * Math.PI * k * i) / 32))) / (Math.PI * k);
    }
    return [a, b];
  };
  const cos = Float64Array.from({ length: N }, (_, i) => Math.cos((2 * Math.PI * i) / N));
  return [0, 1, 2, 3].map((s) => {
    const y = new Float64Array(N),
      out: Float32Array[] = [];
    for (let k = 1; k <= TOP; k++) {
      const [a, b] = coef(s, k);
      if (Math.abs(a) + Math.abs(b) > 1e-6)
        for (let i = 0; i < N; i++) y[i] += a * cos[(k * i) & (N - 1)] + b * cos[(k * i - N / 4) & (N - 1)];
      if ((k & (k - 1)) === 0) out.push(Float32Array.from(y));
    }
    return out;
  });
}
const GP = 0.00752,
  GT = 0.00851,
  GN = 0.00494;
export class Synth {
  frames: Float32Array = new Float32Array(R.size);
  n = 1;
  /** 表の終わりから戻る先 */
  back = 0;
  pos = 0;
  speed = 1;
  on = false;
  mute = [false, false, false, false];
  private ph = [0, 0, 0];
  private v = [0, 0, 0, 0];
  private hz = [440, 440, 110];
  private w = [new Float64Array(3), new Float64Array(3)];
  private lfsr = 1;
  private nt = 0;
  private np = 4;
  private tap = 1;
  constructor(
    private readonly sr: number,
    private readonly tab: Float32Array[][],
    private readonly fps: number,
  ) {}
  private read(s: number, f: number, ph: number): number {
    const top = (this.sr * 0.47) / f;
    let m = 0;
    while (m < 9 && 2 << m <= top) m++;
    const t = this.tab[s][m],
      x = ph * N,
      i = x | 0,
      r = x - i;
    return t[i & (N - 1)] * (1 - r) + t[(i + 1) & (N - 1)] * r;
  }
  /** out は混ぜた音、each は 4 つの音を別々に取り出す所 */
  process(out: Float32Array, each?: Float32Array[]): void {
    const k = 1 - Math.exp(-1 / (0.0012 * this.sr)),
      F = this.frames;
    for (let i = 0; i < out.length; i++) {
      if (this.on) {
        this.pos += (this.fps * this.speed) / this.sr;
        if (this.pos >= this.n) this.pos -= this.n - this.back;
      }
      const o = Math.min(this.n - 1, Math.floor(this.pos)) * R.size;
      let s = 0;
      for (let c = 0; c < 2; c++) {
        const b = c * 3,
          vt = this.on && !this.mute[c] ? F[o + b + 1] : 0;
        this.v[c] += (vt - this.v[c]) * k;
        if (vt > 0) this.hz[c] = F[o + b];
        const w = this.w[c],
          d = F[o + b + 2];
        this.ph[c] += this.hz[c] / this.sr;
        if (this.ph[c] >= 1) this.ph[c] -= 1;
        let y = 0;
        for (let j = 0; j < 3; j++) {
          if (vt > 0) w[j] += ((j === d ? 1 : 0) - w[j]) * k;
          if (w[j] > 1e-3 && this.v[c] > 1e-3) y += w[j] * this.read(j, this.hz[c], this.ph[c]);
        }
        y *= this.v[c] * GP;
        s += y;
        if (each) each[c][i] = y;
      }
      const t = this.on && !this.mute[2] ? F[o + R.v3] : 0;
      this.v[2] += (t * 15 - this.v[2]) * k;
      if (t > 0) this.hz[2] = F[o + R.h3];
      this.ph[2] += this.hz[2] / this.sr;
      if (this.ph[2] >= 1) this.ph[2] -= 1;
      const ty = this.v[2] > 1e-3 ? this.read(3, this.hz[2], this.ph[2]) * this.v[2] * GT : 0;
      s += ty;
      if (each) each[2][i] = ty;
      const nv = this.on && !this.mute[3] ? F[o + R.v4] : 0;
      this.v[3] += (nv - this.v[3]) * k;
      if (nv > 0) {
        this.np = NOISE[F[o + R.p4]];
        this.tap = F[o + R.s4] ? 6 : 1;
      }
      let ny = 0;
      if (this.v[3] > 1e-3) {
        /* 1 サンプルの間の平均を取り、折り返しを減らす */
        const step = CPU / this.sr;
        let left = step,
          a = 0;
        while (left > 0) {
          const d = Math.min(left, this.nt);
          a += d * (this.lfsr & 1 ? 0 : 1);
          this.nt -= d;
          left -= d;
          if (this.nt <= 0) {
            const fb = (this.lfsr ^ (this.lfsr >> this.tap)) & 1;
            this.lfsr = (this.lfsr >> 1) | (fb << 14);
            this.nt += this.np;
          }
        }
        ny = (a / step - 0.5) * this.v[3] * GN;
      }
      s += ny;
      if (each) each[3][i] = ny;
      out[i] = s;
    }
  }
}
