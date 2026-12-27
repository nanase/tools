/**
 * オーバーサンプリングのページの計算。波形を n 倍のサンプリング周波数で作り、ローパスフィルタを通して n 個に 1 個へ間引く。
 * 図（fig.ts）は成分の一覧（analyze）とサンプル（renderOut・renderHi）を、音（worklet.ts）は Gen を使う
 */

import { ampDbFloor, powerDb } from '@lib/num/db';

/** 図の出力のサンプリング周波数 [Hz]。音もこの値で鳴らす（AudioContext を 48 kHz で作る） */
export const FS = 48000;
/** 倍率 */
export const RATES = [1, 2, 4, 8, 16] as const;
/** ローパスフィルタのタップ数は 倍率 × TAPS + 1 */
export const TAPS = 64;
/** ローパスフィルタのカットオフ（出力のサンプリング周波数に対する比） */
export const CUT = 0.45;
/** クリップの前に掛ける倍率 */
export const CLIP_GAIN = 4;
/** パルス波の 1 の割合 */
export const DUTY = 0.25;
/** スイープの範囲 [Hz] */
export const SWEEP_LO = 100,
  SWEEP_HI = 20000;

const TAU = 2 * Math.PI;

export type WaveId = 'sine' | 'tri' | 'square' | 'pulse' | 'saw' | 'clip';

export interface Wave {
  /** 位相 p（0 以上 1 未満）での値 */
  gen(p: number): number;
  /** k 倍音の振幅（正弦波の振幅 1 が 0 dB） */
  amp(k: number): number;
  /** 図で真ん中に固定する所（角・上がりの 0）の位相 */
  edge: number;
}

/* クリップした正弦波の倍音（1 周期を DFT。奇数倍音だけで、1/k² で小さくなるので 1023 倍音まで） */
let clipAmp: Float64Array | null = null;
function clipA(k: number): number {
  if (!clipAmp) {
    const M = 4096,
      K = 1023,
      x = new Float64Array(M),
      a = new Float64Array(K + 1);
    for (let i = 0; i < M; i++) x[i] = Math.max(-1, Math.min(1, CLIP_GAIN * Math.sin((TAU * i) / M)));
    for (let k1 = 1; k1 <= K; k1 += 2) {
      /* sin の漸化式で 1 周を回す */
      const c = Math.cos((TAU * k1) / M),
        s1 = Math.sin((TAU * k1) / M);
      let s = 0,
        cs = 1,
        sn = 0;
      for (let i = 0; i < M; i++) {
        s += x[i] * sn;
        const t = cs * c - sn * s1;
        sn = sn * c + cs * s1;
        cs = t;
      }
      a[k1] = Math.abs((2 * s) / M);
    }
    clipAmp = a;
  }
  return k < clipAmp.length ? clipAmp[k] : 0;
}

/* パルス波は平均が 0 になるよう、1 と −DUTY / (1 − DUTY) を行き来する */
const PULSE_LO = -DUTY / (1 - DUTY),
  PULSE_STEP = 1 - PULSE_LO;

export const WAVES: Record<WaveId, Wave> = {
  sine: { gen: (p) => Math.sin(TAU * p), amp: (k) => (k === 1 ? 1 : 0), edge: 0 },
  tri: {
    gen: (p) => (p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4),
    amp: (k) => (k & 1 ? 8 / (Math.PI * Math.PI * k * k) : 0),
    edge: 0.25,
  },
  square: { gen: (p) => (p < 0.5 ? 1 : -1), amp: (k) => (k & 1 ? 4 / (Math.PI * k) : 0), edge: 0 },
  pulse: {
    gen: (p) => (p < DUTY ? 1 : PULSE_LO),
    amp: (k) => ((2 * PULSE_STEP) / (Math.PI * k)) * Math.abs(Math.sin(Math.PI * k * DUTY)),
    edge: 0,
  },
  saw: { gen: (p) => 1 - 2 * p, amp: (k) => 2 / (Math.PI * k), edge: 0 },
  clip: { gen: (p) => Math.max(-1, Math.min(1, CLIP_GAIN * Math.sin(TAU * p))), amp: clipA, edge: 0 },
};

/** ローパスフィルタ（ブラックマン窓の sinc）。倍率ごとに 1 つ */
export interface Fir {
  n: number;
  /** タップ数 */
  L: number;
  /** 真ん中のタップ */
  c: number;
  h: Float32Array;
  /** 0 から n × fs / 2 までを G 等分した振幅特性 */
  mag: Float32Array;
  G: number;
}
const FIRS = new Map<number, Fir>();
/** 倍率 n のローパスフィルタ（作ったものを使い回す） */
export function fir(n: number): Fir {
  const got = FIRS.get(n);
  if (got) return got;
  const L = TAPS * n + 1,
    c = (L - 1) / 2,
    fc = CUT / n,
    h = new Float64Array(L);
  let s = 0;
  for (let i = 0; i < L; i++) {
    const m = i - c,
      sn = m === 0 ? 2 * fc : Math.sin(TAU * fc * m) / (Math.PI * m),
      w = 0.42 - 0.5 * Math.cos((TAU * i) / (L - 1)) + 0.08 * Math.cos((2 * TAU * i) / (L - 1));
    h[i] = sn * w;
    s += h[i];
  }
  for (let i = 0; i < L; i++) h[i] /= s;
  const G = 4096,
    mag = new Float32Array(G + 1);
  for (let g = 0; g <= G; g++) {
    const w = (Math.PI * g) / G;
    let re = h[c];
    for (let i = 1; i <= c; i++) re += 2 * h[c + i] * Math.cos(i * w);
    mag[g] = Math.abs(re);
  }
  const F: Fir = { n, L, c, h: Float32Array.from(h), mag, G };
  FIRS.set(n, F);
  return F;
}
/** 倍率 n のローパスフィルタの、周波数 f [Hz] での振幅（f は 0〜n × fs / 2） */
export function hmag(n: number, f: number, fs = FS): number {
  const F = fir(n),
    x = Math.max(0, Math.min(F.G, (f / ((n * fs) / 2)) * F.G)),
    i = Math.min(F.G - 1, Math.floor(x)),
    u = x - i;
  return F.mag[i] * (1 - u) + F.mag[i + 1] * u;
}

/** 周波数 f を、サンプリング周波数 r で標本化したときに現れる 0〜r / 2 の位置へ折り返す */
export const fold = (f: number, r: number): number => {
  const m = f % r;
  return m > r / 2 ? r - m : m;
};
export const db = (a: number): number => ampDbFloor(a, 1e-12);

export interface Setting {
  wave: WaveId;
  /** 基本周波数 [Hz] */
  f0: number;
  /** 倍率 */
  n: number;
  /** ローパスフィルタを通すか */
  lpf: boolean;
}

/** 図に描く倍音の上限 [Hz]（16 倍の速さで作るときの 4 周分） */
const F_TOP = FS * 16 * 4;

/** 成分の一覧。i 番目は k[i] 倍音 */
export interface Comps {
  k: Int32Array;
  /** 作った段（n × fs）での位置 */
  f1: Float64Array;
  /** 元の振幅 */
  a0: Float64Array;
  /** ローパスフィルタのあとの振幅 */
  a1: Float64Array;
  /** 出力（fs）での位置 */
  f2: Float64Array;
  /** 出力でも本来の位置にある（fs / 2 より低い）か */
  gen: Uint8Array;
  /** 作った段で本来の位置にある（n × fs / 2 より低い）か */
  gen1: Uint8Array;
  /** 折り返した成分の電力の和と本来の倍音の電力の和の比 [dB]（折り返しがなければ −Infinity） */
  aliasDb: number;
}
export function analyze(s: Setting, fs = FS): Comps {
  const W = WAVES[s.wave],
    R = s.n * fs,
    kmax = Math.max(1, Math.min(200000, Math.floor(F_TOP / s.f0)));
  const K: number[] = [],
    F1: number[] = [],
    A0: number[] = [],
    A1: number[] = [],
    F2: number[] = [],
    G2: number[] = [],
    G1: number[] = [];
  let pg = 0,
    pa = 0;
  for (let k = 1; k <= kmax; k++) {
    const a = W.amp(k);
    if (a < 1e-7) continue;
    const f = k * s.f0,
      f1 = fold(f, R),
      a1 = s.lpf ? a * hmag(s.n, f1, fs) : a,
      gen = f < fs / 2;
    K.push(k);
    F1.push(f1);
    A0.push(a);
    A1.push(a1);
    F2.push(fold(f1, fs));
    G2.push(gen ? 1 : 0);
    G1.push(f < R / 2 ? 1 : 0);
    if (gen) pg += a1 * a1;
    else pa += a1 * a1;
  }
  return {
    k: Int32Array.from(K),
    f1: Float64Array.from(F1),
    a0: Float64Array.from(A0),
    a1: Float64Array.from(A1),
    f2: Float64Array.from(F2),
    gen: Uint8Array.from(G2),
    gen1: Uint8Array.from(G1),
    aliasDb: pa > 0 && pg > 0 ? powerDb(pa / pg) : -Infinity,
  };
}

export const wrap = (p: number): number => {
  const q = p % 1;
  return q < 0 ? q + 1 : q;
};

/** 出力のサンプル n0 〜 n0 + count − 1（時刻 n / fs）。phase0 は時刻 0 の位相 [周] */
export function renderOut(s: Setting, phase0: number, n0: number, count: number, fs = FS): Float32Array {
  const W = WAVES[s.wave],
    inc = s.f0 / (s.n * fs),
    y = new Float32Array(count),
    x = (j: number) => W.gen(wrap(phase0 + j * inc));
  if (!s.lpf) {
    for (let i = 0; i < count; i++) y[i] = x((n0 + i) * s.n);
    return y;
  }
  const F = fir(s.n);
  for (let i = 0; i < count; i++) {
    const c = (n0 + i) * s.n + F.c;
    let v = 0;
    for (let t = 0; t < F.L; t++) v += F.h[t] * x(c - t);
    y[i] = v;
  }
  return y;
}

/** 作った段のサンプル 0, step, 2 step, …（時刻 j / (n × fs)）。filtered ならローパスフィルタのあと */
export function renderHi(
  s: Setting,
  phase0: number,
  count: number,
  filtered: boolean,
  step = 1,
  fs = FS,
): Float32Array {
  const W = WAVES[s.wave],
    inc = s.f0 / (s.n * fs),
    y = new Float32Array(count),
    x = (j: number) => W.gen(wrap(phase0 + j * inc));
  if (!filtered || !s.lpf) {
    for (let i = 0; i < count; i++) y[i] = x(i * step);
    return y;
  }
  const F = fir(s.n);
  for (let i = 0; i < count; i++) {
    let v = 0;
    for (let t = 0; t < F.L; t++) v += F.h[t] * x(i * step + F.c - t);
    y[i] = v;
  }
  return y;
}

/** 時刻 t [s] のスイープの周波数（dur 秒で SWEEP_LO から SWEEP_HI まで指数関数的に上がり、繰り返す） */
export const sweepF = (t: number, dur: number): number => SWEEP_LO * (SWEEP_HI / SWEEP_LO) ** wrap(t / dur);

/** 音を 1 サンプルずつ作る（ワークレットで使う）。設定を変えても位相はつながる */
export class Gen {
  private ph = 0;
  private buf = new Float32Array(2 * (TAPS * 16 + 1));
  private w = 0;
  private n = 0;
  constructor(readonly fs: number) {}
  /** out を埋める。f はサンプルごとの周波数（i 番目のサンプルの周波数を返す） */
  render(out: Float32Array, s: Omit<Setting, 'f0'>, f: (i: number) => number): void {
    const N = s.n,
      F = fir(N),
      L = F.L,
      h = F.h,
      buf = this.buf,
      gen = WAVES[s.wave].gen;
    if (N !== this.n) {
      this.n = N;
      buf.fill(0);
      this.w = 0;
    }
    let ph = this.ph,
      w = this.w;
    for (let i = 0; i < out.length; i++) {
      const inc = f(i) / (N * this.fs);
      for (let j = 0; j < N; j++) {
        ph += inc;
        if (ph >= 1) ph -= 1;
        const v = gen(ph);
        w = w + 1 === L ? 0 : w + 1;
        buf[w] = v;
        buf[w + L] = v;
      }
      if (s.lpf) {
        let y = 0;
        for (let t = 0; t < L; t++) y += h[t] * buf[w + 1 + t];
        out[i] = y;
      } else out[i] = buf[w];
    }
    this.ph = ph;
    this.w = w;
  }
}
