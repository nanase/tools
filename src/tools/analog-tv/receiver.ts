/** 受像機。届いた信号から同期・明るさ・色を取り出し、走査線を 1 本ずつ作る */
import { BURST, BURST_END, COS, FIELD, FRAME, FS, RING, SIN, type Signal, SPL, SYNC } from './ntsc';

/** 映り方を決める条件 */
export interface Cond {
  /** 電波の強さ [dB]（よく映る強さを 0 とする）。null は電波なし */
  level: number | null;
  /** 反射波の強さ（直接届く電波を 1 とする）と、経路差 [m] */
  echo: number;
  far: number;
  /** 水平・垂直の発振のずれ [%] */
  hh: number;
  vh: number;
  /** 色の濃さ（1 がふつう）と色合い [°] */
  sat: number;
  tint: number;
}
export const GOOD: Cond = { level: 0, echo: 0, far: 750, hh: 0, vh: 0, sat: 1, tint: 0 };

/** 走査線を置く表の大きさ。横は水平の発振の 1 周期、縦は 1 画面の 525 本と余り */
export const RW = SPL;
export const RH = 600;

/** 走査線 1 本 */
export interface Line {
  /** 走査の表での行 */
  row: number;
  /** 初めの発振の位相と、1 サンプルの進み */
  p0: number;
  inc: number;
  /** 使ったサンプルの数 */
  n: number;
  /** サンプルごとの同期信号（1 なら同期） */
  sync: Uint8Array;
  /** 位相 0〜1 を RW 等分した所の、復調した信号・明るさ・色の 2 成分・画面の色 */
  sig: Float32Array;
  y: Float32Array;
  u: Float32Array;
  v: Float32Array;
  rgb: Uint8Array;
  /** カラーバーストを読めなかったか */
  lost: boolean;
  /** 白黒にしたか。読めなかったときと、色の濃さが 0 のとき */
  mono: boolean;
}
/** 1 本に使うサンプルの上限（発振が最も遅いとき） */
const MAX = 1100;
export const newLine = (): Line => ({
  row: 0,
  p0: 0,
  inc: 1 / SPL,
  n: SPL,
  sync: new Uint8Array(MAX),
  sig: new Float32Array(RW),
  y: new Float32Array(RW),
  u: new Float32Array(RW),
  v: new Float32Array(RW),
  rgb: new Uint8Array(RW * 4),
  lost: false,
  mono: false,
});

/** 乱数の列（線形合同法）。いつも同じ雑音になる */
const lcg = (seed: number) => (): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
  return seed >>> 0;
};
/** 帯域 4.2 MHz の雑音の表（実効値 1） */
const NT = 1 << 17;
function makeNoise(): Float32Array {
  const next = lcg(1);
  const rnd = (): number => next() / 2 ** 32;
  const white = new Float32Array(NT + 16);
  for (let i = 0; i < white.length; i++)
    white[i] = Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const f = 4.2e6 / FS;
  const k = Array.from({ length: 17 }, (_, j) => {
    const i = j - 8;
    const sinc = i ? Math.sin(2 * Math.PI * f * i) / (Math.PI * i) : 2 * f;
    return sinc * (0.54 + 0.46 * Math.cos((Math.PI * i) / 8));
  });
  const g = 1 / Math.sqrt(k.reduce((a, c) => a + c * c, 0));
  const o = new Float32Array(NT + MAX);
  for (let i = 0; i < NT; i++) {
    let s = 0;
    for (let j = 0; j < 17; j++) s += k[j] * white[i + j];
    o[i] = s * g;
  }
  o.copyWithin(NT, 0, MAX);
  return o;
}
let table: Float32Array | null = null;
function noiseTable(): Float32Array {
  table ??= makeNoise();
  return table;
}

/** よく映る強さ（0 dB）のときの、75 Ω の端子の電圧 [dBµV] */
const REF = 66;
/** 受像機の中の雑音 [dBµV]。75 Ω・4.2 MHz の熱雑音 1.1 µV に、受像機の雑音指数 7 dB を足す */
const FLOOR = 8;
/** 電波がないときの雑音。明るさの変化を抑えて、まぶしくしない */
const SNOW = 0.5;
/** 雑音の実効値（同期の先端の強さを 1 とする） */
export const noiseOf = (level: number): number => 10 ** (-(level + REF - FLOOR) / 20) / Math.SQRT2;
/** 映像の S/N [dB]（白と黒の差と、雑音の実効値の比） */
export const snOf = (level: number): number => 20 * Math.log10(0.625 / noiseOf(level));
/** 経路差 [m] で遅れるサンプルの数 */
export const delayOf = (far: number): number => Math.round((far / 299_792_458) * FS);

const TAU = 2 * Math.PI;
/** 同期パルスの真ん中の位相 */
const MID = SYNC / 2 / SPL + 0.004;
const mod = (a: number, n: number): number => ((a % n) + n) % n;
/** 色を消す（カラーキラー）しきい値。バーストの大きさと、向きのそろい方 */
const KILL_AMP = 0.05;
const KILL_FIT = 0.45;

export class Receiver {
  c: Cond = { ...GOOD };
  /** 次に読むサンプル */
  s = 0;
  /** 水平の発振の位相と、速さの補正 */
  private p = 0;
  private f = 0;
  /** 自動利得制御が見ている同期の先端の強さ */
  private gain = 1;
  /** 垂直同期を見つける積分、垂直の発振の時刻 [サンプル]、垂直同期の中にいるか */
  private integ = 0;
  private vt = 0;
  private wide = false;
  /** 読み取ったバーストの sin・cos 成分と、大きさの 2 乗の平均 */
  private bs = -0.2;
  private bc = 0;
  private bp = 0.04;
  private readonly rnd = lcg(7);
  private readonly noise = noiseTable();
  private readonly e = new Float32Array(MAX + 2);
  private readonly yy = new Float32Array(MAX);
  private readonly uu = new Float32Array(MAX);
  private readonly vv = new Float32Array(MAX);
  private readonly tmp = new Float32Array(MAX);
  /** 同期が合っているときの、信号に対する発振の位置 */
  private o: [number, number] = [0, 0];

  constructor(readonly src: Signal) {}

  /** 同期が合っている今の、信号に対する発振の位置を覚える */
  mark(): void {
    this.o = [this.s - this.vt, this.p - this.s / SPL];
  }
  /** 発振を合った位置へ戻す（条件を替えたとき、合い直すまでの長い流れを省く） */
  align(): void {
    this.vt = mod(this.s - this.o[0], FIELD);
    this.p = mod(this.o[1] + this.s / SPL + 0.5, 1) - 0.5;
    this.f = 0;
    this.integ = 0;
    this.wide = false;
  }
  /** 1 フレームを飛ばす。色副搬送波は 1 フレームで半周期ずれるので、覚えた向きも逆にする */
  skip(): void {
    this.src.skip();
    this.s += FRAME;
    this.bs = -this.bs;
    this.bc = -this.bc;
  }

  /** 次の 1 本を l に書く。水平の発振が 1 周するまでの信号を使う */
  next(l: Line): void {
    const { c, e, p: p0, s: s0 } = this;
    const inc = (1 + c.hh / 100 + this.f) / SPL;
    const N = Math.min(MAX, Math.max(500, Math.ceil((1 - p0) / inc)));
    l.p0 = p0;
    l.inc = inc;
    l.n = N;
    this.src.ensure(s0 + N);
    this.detect(N);
    const row = Math.round((2 * this.vt) / SPL);
    this.lockOn(l.sync, N, inc);
    this.color(l, N, row < 20);
    const { yy, uu, vv } = this;
    const { sig, y, u, v, rgb } = l;
    /* サンプルの列を、発振の位相で等分した位置へ移す */
    for (let x = 0; x < RW; x++) {
      const t = ((x + 0.5) / RW - p0) / inc;
      const i = t < 0 ? 0 : t > N - 2 ? N - 2 : t | 0;
      const g = t < i ? 0 : t > i + 1 ? 1 : t - i;
      const Y = yy[i] + (yy[i + 1] - yy[i]) * g;
      const U = uu[i];
      const V = vv[i];
      sig[x] = e[i];
      y[x] = Y;
      u[x] = U;
      v[x] = V;
      const o = x * 4;
      rgb[o] = q8(Y + 1.14 * V);
      rgb[o + 1] = q8(Y - 0.395 * U - 0.581 * V);
      rgb[o + 2] = q8(Y + 2.032 * U);
      rgb[o + 3] = 255;
    }
    l.row = Math.min(RH - 1, row);
    this.s += N;
  }

  /** 電波の強さの変化（包絡線）を取り出し、同期の先端の強さをそろえて映像信号に戻す */
  private detect(N: number): void {
    const { c, e, noise, s: s0 } = this;
    const { ring } = this.src;
    const amp = c.level === null ? 0 : 1;
    const sn = c.level === null ? SNOW : noiseOf(c.level);
    const r1 = this.rnd() & (NT - 1);
    const r2 = this.rnd() & (NT - 1);
    const d = delayOf(c.far);
    const ea = c.echo * amp;
    /* 反射波は搬送波の位相もずれて届く。ここでは 40° に決める */
    const er = ea * 0.766;
    const ei = ea * 0.643;
    let q = s0 % RING;
    let qe = mod(s0 - d, RING);
    let top = 0;
    let box = 0;
    for (let i = 0; i < N; i++) {
      let re = amp * (0.75 - 0.625 * ring[q]) + sn * noise[r1 + i];
      let im = sn * noise[r2 + i];
      if (ea) {
        const m = 0.75 - 0.625 * ring[qe];
        re += er * m;
        im += ei * m;
        if (++qe === RING) qe = 0;
      }
      if (++q === RING) q = 0;
      const a = Math.sqrt(re * re + im * im);
      e[i] = a;
      box += a;
      if (i >= 24) {
        box -= e[i - 24];
        if (box > top) top = box;
      }
    }
    this.gain += (top / 24 - this.gain) * 0.06;
    const G = 1.6 / Math.max(1e-3, this.gain);
    for (let i = 0; i < N; i++) e[i] = 1.2 - e[i] * G;
  }

  /** 同期を切り出し、水平・垂直の発振を合わせる */
  private lockOn(sync: Uint8Array, N: number, inc: number): void {
    const { e, p: p0 } = this;
    const free = FIELD * (1.06 + this.c.vh / 100);
    /* これより早い同期信号は受け付けない。周期を長くしても、正しい周期の信号は受け付ける */
    const early = Math.min(free * 0.78, FIELD * 0.95);
    let err = 0;
    let lp = e[0];
    let { integ, vt, wide } = this;
    for (let i = 0; i < N; i++) {
      lp += (e[i] - lp) * 0.22;
      const on = lp < -0.2 ? 1 : 0;
      sync[i] = on;
      if (on) err += Math.sin(TAU * (p0 + i * inc - MID));
      integ += (on - integ) / 900;
      vt++;
      const w = integ > 0.42;
      if ((w && !wide && vt > early) || vt >= free) vt = 0;
      if (w) wide = true;
      else if (integ < 0.25) wide = false;
    }
    this.integ = integ;
    this.vt = vt;
    this.wide = wide;
    err /= SYNC * TAU;
    this.f = Math.max(-0.006, Math.min(0.006, this.f - 0.003 * err));
    this.p = p0 + N * inc - 1 - 0.09 * err;
  }

  /** バーストの向きを基準に、明るさと色を分ける。blank は垂直同期のあたり（バーストがない） */
  private color(l: Line, N: number, blank: boolean): void {
    const { c, e, yy, uu, vv, tmp, s: s0 } = this;
    const { p0, inc } = l;
    const b0 = Math.max(0, Math.round((BURST / SPL - p0) / inc));
    const b1 = Math.min(N, Math.round((BURST_END / SPL - p0) / inc));
    if (b1 > b0 && !blank) {
      let bs = 0;
      let bc = 0;
      for (let i = b0; i < b1; i++) {
        const k = (s0 + i) & 3;
        bs += e[i] * SIN[k];
        bc += e[i] * COS[k];
      }
      bs *= 2 / (b1 - b0);
      bc *= 2 / (b1 - b0);
      this.bs += (bs - this.bs) * 0.06;
      this.bc += (bc - this.bc) * 0.06;
      this.bp += (bs * bs + bc * bc - this.bp) * 0.06;
    }
    const B = Math.hypot(this.bs, this.bc);
    l.lost = B < KILL_AMP || (B * B) / this.bp < KILL_FIT;
    l.mono = l.lost || c.sat === 0;
    /* 読めなければ色の回路を切り、細かい波も明るさとして映す。濃さが 0 なら、色を取り除いた明るさだけが残る */
    if (l.lost) {
      yy.set(e.subarray(0, N));
      uu.fill(0);
      vv.fill(0);
      return;
    }
    /* バーストの大きさで割り、向きを −U の軸に合わせてから、色合いのつまみの角度だけ回す */
    const g = (c.sat * Math.min(2.5, 0.2 / B)) / B;
    const cr = -this.bs * g;
    const ci = this.bc * g;
    const ph = (c.tint * Math.PI) / 180;
    const rr = cr * Math.cos(ph) - ci * Math.sin(ph);
    const ri = cr * Math.sin(ph) + ci * Math.cos(ph);
    for (let i = 0; i < N; i++) {
      const a = e[i > 1 ? i - 2 : i];
      const b = e[i];
      const z = e[i < N - 2 ? i + 2 : i];
      /* 2 サンプル前後と逆向きに振れる成分が色、残りが明るさ */
      const h = (2 * b - a - z) / 4;
      const k = (s0 + i) & 3;
      yy[i] = b - h;
      const qs = 2 * h * SIN[k];
      const qc = 2 * h * COS[k];
      uu[i] = qs * rr - qc * ri;
      vv[i] = qs * ri + qc * rr;
    }
    /* 12 点と 8 点の移動平均を続けてかける（およそ 0.6 MHz まで通す） */
    for (const w of [uu, vv]) {
      box(w, tmp, N, 12);
      box(tmp, w, N, 8);
    }
  }
}
/** n 点の移動平均 */
function box(a: Float32Array, o: Float32Array, N: number, n: number): void {
  const d = n / 2;
  let s = 0;
  for (let i = 0; i < N + d; i++) {
    if (i < N) s += a[i];
    if (i >= n) s -= a[i - n];
    if (i >= d) o[i - d] = s / n;
  }
}
const q8 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 255 : v * 255);
