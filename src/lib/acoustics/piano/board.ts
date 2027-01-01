/**
 * 響板の表（board-data.ts）を、サンプリング周波数に合わせて使う形にする（DOM に依存しない）。
 * 駒の力から聴く位置の音圧までを、打った直後の短い応答（early）と、その後のモードの和に分けて持つ。
 * 低い周波数は弦と互いに影響し合う計算（low.ts）が受け持つので、その音（lowSound）は打った直後の波形から引く
 */
import { fft, ifft, type Plan, plan } from '@lib/dsp/fft';
import { BASE_FS, type BoardData, LEAD_S, REST_FS, type WaveSet } from './board-data';
import { restAt } from './board-rate';
import { BOARD_TOP, decimation, type LowBoard } from './low';
import { KEY_LO, KEYS } from './strings';

const W2 = 2 * Math.PI;
/** early からモードの和へ渡すときに重ねる長さ（サンプル） */
export const FADE = 128;
/** early の長さの上限 [s]（表の波形の長さ） */
const EARLY_S = 2048 / BASE_FS;
/** 伝わり方の表の目盛り: 始まり [Hz]・1 目盛りの比・数 */
const GRID_LO = 25,
  GRID_R = 1.003,
  GRID_N = 2100;
/** 補う前の標本を取る範囲（表の標本の数） */
const SINC = 12;

const i0 = (x: number): number => {
  let s = 1,
    t = 1;
  for (let k = 1; k < 30; k++) {
    t *= (x / (2 * k)) ** 2;
    s += t;
  }
  return s;
};
/** カイザー窓の低域通過フィルタ（長さ 2·half + 1、係数の和は 1、fc は遮断周波数 ÷ 標本化周波数） */
export function lowpass(half: number, fc: number, beta: number, edge = half): Float64Array {
  const h = Float64Array.from({ length: 2 * half + 1 }, (_, i) => {
      const x = i - half,
        u = x / edge;
      return (x ? Math.sin(W2 * fc * x) / (Math.PI * x) : 2 * fc) * i0(beta * Math.sqrt(Math.max(0, 1 - u * u)));
    }),
    s = h.reduce((a, b) => a + b, 0);
  return h.map((x) => x / s);
}
/** 左右対称の FIR の、角周波数 w（1 サンプルあたり）での大きさ */
export const firGain = (h: Float64Array, w: number): number => {
  const m = (h.length - 1) / 2;
  let s = h[m];
  for (let i = 1; i <= m; i++) s += 2 * h[m + i] * Math.cos(w * i);
  return s;
};

/** 低い側の計算とやり取りするフィルタ: 結果のあいだを補うもの（up）と、力を間引くもの（down） */
export interface LowFilters {
  dec: number;
  /** up の長さの半分（サンプル） */
  half: number;
  up: Float64Array;
  down: Float64Array;
}
export function lowFilters(fs: number): LowFilters {
  const dec = decimation(fs),
    half = 8 * dec;
  return { dec, half, up: lowpass(half, 0.5 / dec, 7.6, half + 1), down: lowpass(4 * dec, 1550 / 3000 / dec, 5) };
}

/** 角周波数の順に並んだ目盛りの値から、x での値を直線で補う */
const interp = (x: number, xs: readonly number[], ys: ArrayLike<number>): number => {
  if (x <= xs[0]) return ys[0];
  let i = 1;
  while (i < xs.length - 1 && x > xs[i]) i++;
  const u = Math.min(1, (x - xs[i - 1]) / (xs[i] - xs[i - 1]));
  return ys[i - 1] + (ys[i] - ys[i - 1]) * u;
};

/** 大きさ db [dB]（bin 0〜N/2）の最小位相のフィルタを、p の re・im（周波数の側）に作る */
export function minimumPhase(p: Plan, db: (bin: number) => number): void {
  const { N, re, im } = p;
  for (let i = 0; i <= N / 2; i++) {
    re[i] = (db(i) * Math.LN10) / 20;
    im[i] = 0;
    if (i && i < N / 2) {
      re[N - i] = re[i];
      im[N - i] = 0;
    }
  }
  ifft(p);
  for (let i = 1; i < N / 2; i++) {
    re[i] *= 2;
    re[N - i] = 0;
  }
  im.fill(0);
  fft(p);
  for (let i = 0; i < N; i++) {
    const a = Math.exp(re[i]),
      b = im[i];
    re[i] = a * Math.cos(b);
    im[i] = a * Math.sin(b);
  }
}

/** 表の波形を fs で標本化し直し、力 1 サンプルあたりの大きさにそろえる（左右の組、n 点） */
function resample(w: WaveSet, fs: number, n: number, lead: number): (row: Float32Array) => Float64Array {
  const r = w.fs / fs,
    gain = BASE_FS / fs,
    fc = Math.min(1, fs / w.fs) * 0.5,
    span = SINC / (2 * fc),
    at = new Int32Array(n),
    taps = 2 * Math.ceil(span),
    h = new Float32Array(n * taps);
  for (let i = 0; i < n; i++) {
    /* 表の時刻 0 は LEAD_S 秒後、こちらの時刻 0 は lead サンプル後 */
    const t = (i - lead) * r + LEAD_S * w.fs,
      a = Math.floor(t) - taps / 2 + 1;
    at[i] = a;
    for (let j = 0; j < taps; j++) {
      const x = a + j - t,
        u = x / span;
      if (Math.abs(u) < 1)
        h[i * taps + j] =
          (gain *
            (Math.abs(x) < 1e-9 ? 2 * fc : Math.sin(W2 * fc * x) / (Math.PI * x)) *
            i0(8 * Math.sqrt(1 - u * u))) /
          i0(8);
    }
  }
  return (row) => {
    const o = new Float64Array(2 * n);
    for (let i = 0; i < n; i++) {
      let a = 0,
        b = 0;
      for (let j = Math.max(0, -at[i]), e = Math.min(taps, w.len - at[i]); j < e; j++) {
        const g = h[i * taps + j],
          q = 2 * (at[i] + j);
        a += g * row[q];
        b += g * row[q + 1];
      }
      o[2 * i] = a;
      o[2 * i + 1] = b;
    }
    return o;
  };
}

/** 長さ nf の複素スペクトル（実部 = 左、虚部 = 右の波形を変換したもの） */
export interface Spec {
  re: Float64Array;
  im: Float64Array;
}

export class BoardSound {
  readonly n: number;
  readonly filters: LowFilters;
  /** early の長さ（サンプル。FADE の倍数） */
  readonly len: number;
  /** early のスペクトルの長さ。力と応答の両方が len 点なので、2 倍を取って終わりが頭へ回り込まないようにする */
  readonly nf: number;
  /** モードの極 [1/s] と、1 サンプルぶんの回転 */
  readonly lr: Float64Array;
  readonly li: Float64Array;
  readonly er: Float64Array;
  readonly ei: Float64Array;
  /** モードの速さ → 左右の音圧（左の実部・虚部、右の実部・虚部）。極が 1 つの形の留数 */
  readonly rl: Float64Array[];
  /** 低い側の計算が受け持たないモードの割合（境目の下は 0、上は 1） */
  readonly share: Float64Array;
  private readonly cor: (Spec | null)[] = Array(KEYS).fill(null);
  private readonly spec: (Spec[] | null)[] = Array(KEYS).fill(null);
  private readonly amp: (Float64Array[] | null)[] = Array(KEYS).fill(null);
  private readonly grid: (Float32Array | null)[] = Array(KEYS).fill(null);
  private readonly lags: number[] = [];
  private readonly tail: (Float64Array | null)[] = Array(KEYS).fill(null);
  private readonly wave: ((row: Float32Array) => Float64Array)[];
  private readonly lowOut: Float64Array;
  private readonly M: number;

  constructor(
    readonly d: BoardData,
    readonly fs: number,
  ) {
    const { n, f, eta, rad } = d;
    this.n = n;
    this.filters = lowFilters(fs);
    this.len = Math.floor((EARLY_S * fs) / FADE) * FADE;
    this.nf = Math.max(4096, 2 ** Math.ceil(Math.log2(2 * this.len)));
    const F = () => new Float64Array(n);
    this.lr = F();
    this.li = F();
    this.er = F();
    this.ei = F();
    this.share = F();
    this.rl = rad.map(F);
    let M = 0;
    for (let m = 0; m < n; m++) {
      const w = W2 * f[m],
        lr = (-eta[m] * w) / 2,
        li = w * Math.sqrt(1 - eta[m] ** 2 / 4),
        g = Math.exp(lr / fs),
        /* 留数 λ/(λ − λ*) */
        xi = -lr / (2 * li);
      this.lr[m] = lr;
      this.li[m] = li;
      this.er[m] = g * Math.cos(li / fs);
      this.ei[m] = g * Math.sin(li / fs);
      for (let c = 0; c < 4; c += 2) {
        this.rl[c][m] = rad[c][m] * 0.5 - rad[c + 1][m] * xi;
        this.rl[c + 1][m] = rad[c][m] * xi + rad[c + 1][m] * 0.5;
      }
      this.share[m] = li < W2 * BOARD_TOP ? 1 - firGain(this.filters.up, li / fs) : 1;
      if (li < W2 * BOARD_TOP) M = m + 1;
    }
    this.M = M;
    this.wave = [d.h0, d.h1, d.h2].map((w) => resample(w, fs, this.len, this.filters.half));
    /* 低い側の計算が出す音: モードごとの、dec サンプルおきの左右の値 */
    const J = this.steps,
      h = this.filters.dec / fs;
    this.lowOut = new Float64Array(2 * J * M);
    for (let m = 0; m < M; m++) {
      const e = Math.exp(this.lr[m] * h),
        c = e * Math.cos(this.li[m] * h),
        s = e * Math.sin(this.li[m] * h);
      for (let q = 0; q < 2; q++) {
        let a = 2 * h * this.rl[2 * q][m],
          b = 2 * h * this.rl[2 * q + 1][m];
        for (let j = 0; j < J; j++) {
          this.lowOut[2 * (m * J + j) + q] = j ? a : a / 2;
          const z = a * c - b * s;
          b = a * s + b * c;
          a = z;
        }
      }
    }
  }

  private get steps(): number {
    return Math.ceil((this.len + this.filters.down.length) / this.filters.dec) + 1;
  }

  /** low.ts が使う値 */
  lowBoard(): LowBoard {
    const { d, fs } = this,
      r = fs / this.filters.dec,
      { n, len, mix, fir } = d.rest,
      b = { lr: this.lr, li: this.li, rl: this.rl, pb: d.pb, pe: d.pe, pu: d.pu },
      rest = { n, len, mix: Float64Array.from(mix), fir: Float64Array.from(fir) };
    return { ...b, rest: r === REST_FS ? rest : restAt(b, rest, this.M, r) };
  }

  /** 鍵 k（0 から）の駒の力に掛ける補正の、bin 0〜nf/2 の値 */
  correction(k: number): Spec {
    const hit = this.cor[k];
    if (hit) return hit;
    const { bal } = this.d,
      p = plan(this.nf),
      key = k + KEY_LO,
      row = bal.f.map((_, j) =>
        interp(
          key,
          bal.k,
          bal.t.map((r) => r[j]),
        ),
      ),
      lf = bal.f.map(Math.log2),
      df = this.fs / this.nf;
    minimumPhase(p, (i) => interp(Math.log2(Math.max(20, i * df)), lf, row));
    const c = { re: p.re.slice(), im: p.im.slice() };
    this.cor[k] = c;
    return c;
  }
  /** 鍵 k の補正（角周波数 w [rad/s] での複素数） */
  corAt(k: number, w: number): [number, number] {
    const c = this.correction(k),
      u = Math.min(this.nf / 2 - 1, (w * this.nf) / (W2 * this.fs)),
      j = Math.floor(u),
      v = u - j;
    return [c.re[j] * (1 - v) + c.re[j + 1] * v, c.im[j] * (1 - v) + c.im[j + 1] * v];
  }

  /** 鍵 k の駒の力（補正つき） → モードの大きさ（実部・虚部） */
  gain(k: number): Float64Array[] {
    const hit = this.amp[k];
    if (hit) return hit;
    const r = new Float64Array(this.n),
      i = new Float64Array(this.n);
    for (let m = 0; m < this.n; m++) {
      const [a, b] = this.corAt(k, this.li[m]);
      r[m] = this.d.pb[k][m] * a;
      i[m] = this.d.pb[k][m] * b;
    }
    const g = [r, i];
    this.amp[k] = g;
    return g;
  }

  /** 低い側の計算が出す音を、左右の波形で求める。p はモードの値 */
  private lowWave(p: Float32Array): Float64Array {
    const J = this.steps,
      y = new Float64Array(2 * J);
    for (let m = 0; m < this.M; m++) {
      const g = p[m],
        o = 2 * m * J;
      for (let j = 0; j < 2 * J; j++) y[j] += g * this.lowOut[o + j];
    }
    return y;
  }
  /** 同じく、鍵 k の弦の力で、低い側が動かさないモードから出る音 */
  private restWave(k: number): Float64Array {
    const J = this.steps,
      y = new Float64Array(2 * J),
      { n, len, mix, fir } = this.restFir();
    for (let q = 0; q < n; q++)
      for (let c = 0; c < 2; c++)
        for (let j = 0, o = (2 * q + c) * len; j < Math.min(J, len); j++) y[2 * j + c] += mix[k * n + q] * fir[o + j];
    return y;
  }
  private rest: LowBoard['rest'] | null = null;
  private restFir(): LowBoard['rest'] {
    this.rest ??= this.lowBoard().rest;
    return this.rest;
  }

  /** dec サンプルおきの値 y に FIR h を掛けて、out（len 点の左右の組）から引く。時刻 0 は filters.half */
  private spread(y: Float64Array, h: Float64Array, out: Float64Array): void {
    const { half, dec } = this.filters,
      c = (h.length - 1) / 2;
    for (let j = 0; 2 * j < y.length; j++) {
      const a = y[2 * j],
        b = y[2 * j + 1],
        o = half + j * dec - c;
      for (let i = Math.max(0, -o), e = Math.min(h.length, this.len - o); i < e; i++) {
        out[2 * (o + i)] -= a * h[i];
        out[2 * (o + i) + 1] -= b * h[i];
      }
    }
  }

  /** len 点の左右の波形を（あれば補正を掛けて len 点に切り）スペクトルにする */
  private transform(x: Float64Array, cor: Spec | null): Spec {
    const p = plan(this.nf),
      { re, im } = p,
      load = (a: Float64Array): void => {
        re.fill(0);
        im.fill(0);
        for (let i = 0; i < this.len; i++) {
          re[i] = a[2 * i];
          im[i] = a[2 * i + 1];
        }
        fft(p);
      };
    load(x);
    if (cor) {
      for (let i = 0; i < this.nf; i++) {
        const a = re[i],
          b = im[i];
        re[i] = a * cor.re[i] - b * cor.im[i];
        im[i] = a * cor.im[i] + b * cor.re[i];
      }
      ifft(p);
      re.fill(0, this.len);
      im.fill(0, this.len);
      fft(p);
    }
    return { re: re.slice(), im: im.slice() };
  }

  /**
   * 鍵 k の駒の力 b・縁の力 e と、b のうち弦の部分音の分 s（dec サンプルおき。補正と間引きのフィルタを通した値）で、
   * 低い側の計算が出す音（左右の組、len 点）。弦と響板が影響し合う分は入らない。間引きのフィルタで落としきれずに折り返した分も、低い側が出すとおりに入る
   */
  lowSound(k: number, b: Float64Array, e: Float64Array, s: Float64Array): Float64Array {
    const { dec, half, up } = this.filters,
      { d } = this;
    this.lowK[k] ??= [this.lowWave(d.pb[k]), this.lowWave(d.pe[k]), this.restWave(k)];
    const [hb, he, hs] = this.lowK[k],
      n = b.length,
      y = new Float64Array(2 * n),
      o = new Float64Array(2 * this.len);
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 2; c++) {
        let a = 0;
        for (let j = 0, q = 2 * i + c; j <= i; j++, q -= 2) a += b[j] * hb[q] + e[j] * he[q] + s[j] * hs[q];
        y[2 * i + c] = a;
      }
    /* 音を出す側（engine.ts の Upsampler）と同じく、補うフィルタは位相ごとに和を 1 にする */
    if (!this.upN) {
      const sum = new Float64Array(dec);
      up.forEach((x, i) => {
        sum[i % dec] += x;
      });
      this.upN = up.map((x, i) => x / sum[i % dec]);
    }
    for (let j = 0; j < n; j++)
      for (let i = 0, t = j * dec; i <= 2 * half && t < this.len; i++, t++) {
        o[2 * t] += y[2 * j] * this.upN[i];
        o[2 * t + 1] += y[2 * j + 1] * this.upN[i];
      }
    return o;
  }
  private readonly lowK: Float64Array[][] = [];
  private upN: Float64Array | null = null;

  /** 力を間引いてから補うまでの、両方を合わせたフィルタ */
  private both(): Float64Array {
    const { up, down } = this.filters,
      h = new Float64Array(up.length + down.length - 1);
    for (let i = 0; i < up.length; i++) for (let j = 0; j < down.length; j++) h[i + j] += up[i] * down[j];
    return h;
  }
  private thumpS: Spec | null = null;

  /** 鍵 k の打った直後の応答のスペクトル: 駒の力（補正つき）・縁の力 */
  early(k: number): Spec[] {
    const hit = this.spec[k];
    if (hit) return hit;
    const { d } = this,
      s = [
        this.transform(this.wave[0](d.h0.rows[k]), this.correction(k)),
        this.transform(this.wave[1](d.h1.rows[k]), null),
      ];
    this.spec[k] = s;
    return s;
  }
  /** 全体の揺れの応答のスペクトル */
  thump(): Spec {
    if (this.thumpS) return this.thumpS;
    const x = this.wave[2](this.d.h2.rows[0]);
    this.spread(this.lowWave(this.d.pu), this.both(), x);
    this.thumpS = this.transform(x, null);
    return this.thumpS;
  }

  /** 鍵 k の駒の力 → 左右の音圧の、複素周波数 −s + iw での値（補正つき）を o へ書く */
  exact(k: number, w: number, s: number, o: Float64Array | number[]): void {
    const { d, n, lr, li, rl } = this,
      { fs, len } = d.h0,
      x = d.h0.rows[k],
      g = BASE_FS / fs,
      /* 波形の終わりの近くで、モードの和へ滑らかに渡す */
      N1 = len - 32,
      N0 = N1 - 64,
      e = Math.exp(s / fs),
      cr = e * Math.cos(w / fs),
      ci = -e * Math.sin(w / fs);
    let a = 0,
      b = 0,
      c = 0,
      q = 0,
      /* e^(−μt)、t = −LEAD_S から */
      pr = Math.exp(-s * LEAD_S) * Math.cos(w * LEAD_S) * g,
      pi = Math.exp(-s * LEAD_S) * Math.sin(w * LEAD_S) * g;
    for (let i = 0; i < N1; i++) {
      const v = i < N0 ? 1 : 1 - (i - N0 + 0.5) / 64,
        l = x[2 * i] * v,
        r = x[2 * i + 1] * v;
      a += l * pr;
      b += l * pi;
      c += r * pr;
      q += r * pi;
      const z = pr * cr - pi * ci;
      pi = pr * ci + pi * cr;
      pr = z;
    }
    let T = this.tail[k];
    if (!T) {
      /* 渡す所の真ん中からのモードの和 */
      T = new Float64Array(2 * n);
      const t = (N0 + 32) / fs - LEAD_S;
      for (let m = 0; m < n; m++) {
        const u = d.pb[k][m] * Math.exp(lr[m] * t);
        T[2 * m] = u * Math.cos(li[m] * t);
        T[2 * m + 1] = u * Math.sin(li[m] * t);
      }
      this.tail[k] = T;
    }
    const t = (N0 + 32) / fs - LEAD_S,
      E = Math.exp(s * t),
      er = E * Math.cos(w * t),
      ei = -E * Math.sin(w * t);
    let A = 0,
      B = 0,
      C = 0,
      Q = 0;
    for (let m = 0; m < n; m++) {
      /* ∫ e^((λ − μ)t) dt = 1/(μ − λ)。共役の極の分も足す */
      const tr = T[2 * m],
        ti = T[2 * m + 1];
      if (Math.abs(tr) + Math.abs(ti) < 1e-7) continue;
      const u = -s - lr[m],
        v1 = w - li[m],
        v2 = w + li[m],
        d1 = 1 / (u * u + v1 * v1),
        d2 = 1 / (u * u + v2 * v2);
      for (let h = 0; h < 2; h++) {
        const zr = rl[2 * h][m] * tr - rl[2 * h + 1][m] * ti,
          zi = rl[2 * h][m] * ti + rl[2 * h + 1][m] * tr,
          yr = (zr * u + zi * v1) * d1 + (zr * u - zi * v2) * d2,
          yi = (zi * u - zr * v1) * d1 - (zi * u + zr * v2) * d2;
        if (h) {
          C += yr;
          Q += yi;
        } else {
          A += yr;
          B += yi;
        }
      }
    }
    a += A * er - B * ei;
    b += A * ei + B * er;
    c += C * er - Q * ei;
    q += C * ei + Q * er;
    const [x0, x1] = this.corAt(k, w);
    o[0] = a * x0 - b * x1;
    o[1] = a * x1 + b * x0;
    o[2] = c * x0 - q * x1;
    o[3] = c * x1 + q * x0;
  }

  /** 鍵 k の応答の遅れ [s]（表の波形の大きさの重心） */
  private lag(k: number): number {
    const x = this.d.h0.rows[k];
    let a = 0,
      b = 0;
    for (let i = 0; i < x.length; i++) {
      const e = x[i] * x[i];
      a += e;
      b += e * (i >> 1);
    }
    return a ? b / a / this.d.h0.fs - LEAD_S : 0;
  }

  /**
   * exact と同じ値を、鍵ごとの対数の目盛りの表（使う所だけ計算する）から 2 次式で求める。
   * 遅れの分の位相は高い音ほど速く回るので、外してから補って、後で掛ける
   */
  at(k: number, w: number, s: number, o: Float64Array, off: number): void {
    const T = this.grid[k] ?? new Float32Array(4 * GRID_N).fill(Number.NaN),
      lg = Math.log(GRID_R),
      x = Math.min(GRID_N - 2, Math.max(1, Math.log(w / W2 / GRID_LO) / lg)),
      J = Math.min(GRID_N - 2, Math.max(1, Math.round(x))),
      a = x - J,
      b = s / (w * lg),
      qr = a * a - b * b,
      qi = 2 * a * b,
      v = [0, 0, 0, 0];
    this.grid[k] = T;
    this.lags[k] ??= this.lag(k);
    const tau = this.lags[k];
    for (let j = J - 1; j <= J + 1; j++)
      if (Number.isNaN(T[4 * j])) {
        const wj = W2 * GRID_LO * GRID_R ** j,
          cr = Math.cos(wj * tau),
          ci = Math.sin(wj * tau);
        this.exact(k, wj, 0, v);
        for (let c = 0; c < 4; c += 2) {
          T[4 * j + c] = v[c] * cr - v[c + 1] * ci;
          T[4 * j + c + 1] = v[c] * ci + v[c + 1] * cr;
        }
      }
    const g = Math.exp(s * tau),
      gr = g * Math.cos(w * tau),
      gi = -g * Math.sin(w * tau);
    for (let c = 0; c < 4; c += 2) {
      const p = 4 * J + c,
        r1 = T[p],
        i1 = T[p + 1],
        dr = (T[p + 4] - T[p - 4]) / 2,
        di = (T[p + 5] - T[p - 3]) / 2,
        er = (T[p + 4] - 2 * r1 + T[p - 4]) / 2,
        ei = (T[p + 5] - 2 * i1 + T[p - 3]) / 2,
        y = r1 + dr * a - di * b + er * qr - ei * qi,
        z = i1 + dr * b + di * a + er * qi + ei * qr;
      o[off + c] = y * gr - z * gi;
      o[off + c + 1] = y * gi + z * gr;
    }
  }
}
