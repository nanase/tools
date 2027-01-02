/**
 * ピアノの音を作る部分（DOM に依存しない）。AudioWorklet（worklet.ts）と、表示用の計算（tools/piano/worker.ts）で同じものを使う。
 * 出力は聴く位置の左右の音圧で、1 Pa を 1（フルスケール）とする。打鍵ごとの値は attack.ts で求めておき、ここでは
 * 打った直後の波形を流し、その後に鳴る弦のモード・響板のモード・共鳴する弦のモード・低い側の計算（low.ts）を足す。
 * ダンパーは鍵ごとに持ち、鍵を離していてペダルも踏んでいなければ、その鍵の弦のモードに減衰を足す。
 * BLOCK サンプルずつまとめて計算するので、打鍵やダンパーは次の区切りから効く
 */
import { FLOOR, type Hit } from './attack';
import { type BoardSound, FADE, lowpass } from './board';
import { LowCoupling, type LowSpec } from './low';
import type { RingHit, RingSpec } from './resonance';
import { DAMPER_WAIT, KEY_HI, KEY_LO, KEYS } from './strings';

/** まとめて計算するサンプルの数 */
const BLOCK = 128;
/** 同時に回すモードの数の目安（超えると小さいモードから消す） */
const MAX_MODES = 4000;
/** 今の音の大きさに対して、これより小さい響板と共鳴のモードは回さない（−80 dB・−86 dB） */
const CUT = 1e-4;
/** これより小さくなったら計算を休む [Pa]（聞こえる最も小さい音より 30 dB 下） */
const QUIET = 6e-7;

/** 計算に使う値の組。計算用の Worker で作り、音を出すスレッドへ渡す */
export interface EngineSpec {
  /** 打鍵の値（Hit）が、どのピアノのものかを表す番号 */
  id: number;
  fs: number;
  /** 打った直後の波形の長さと、低い側の結果のあいだを補うフィルタの長さの半分（サンプル） */
  len: number;
  half: number;
  /** 響板のモードの極と、左右の音圧への重み */
  lr: Float64Array;
  li: Float64Array;
  rl: Float64Array[];
  low: LowSpec;
  ring: RingSpec;
}
export const engineSpec = (id: number, B: BoardSound, low: LowSpec, ring: RingSpec): EngineSpec => ({
  id,
  fs: B.fs,
  len: B.len,
  half: B.filters.half,
  lr: B.lr,
  li: B.li,
  rl: B.rl,
  low,
  ring,
});

/**
 * 高さごとに計算の細かさを変える。低い振動は 4 点に 1 点、中くらいの振動は 2 点に 1 点だけ計算し、全部を足した後で
 * 1 回だけ間を補う。top・stop は標本化周波数に対する比、half は補うフィルタの長さの半分。
 * フィルタの遅れの分は、振動を先に進めておいて打ち消す
 */
const BANDS = [
  { dec: 4, top: 0.0875, stop: 0.1625, half: 32 },
  { dec: 2, top: 0.1875, stop: 0.3125, half: 20 },
  { dec: 1, top: Number.POSITIVE_INFINITY, stop: 0, half: 0 },
] as const;
const NB = BANDS.length;
const bandOf = (w: number, fs: number): number => {
  const f = w / (2 * Math.PI * fs);
  return f < BANDS[0].top ? 0 : f < BANDS[1].top ? 1 : 2;
};

/** dec サンプルおきの左右の値のあいだを補う */
class Upsampler {
  readonly L: Float64Array;
  readonly R: Float64Array;
  /** 1 ブロックの値の数と、L・R の中で今のブロックが始まる位置 */
  readonly n: number;
  readonly at: number;
  private readonly h: Float64Array[];
  constructor(
    readonly dec: number,
    half: number,
    fc: number,
  ) {
    this.n = BLOCK / dec;
    this.at = (2 * half) / dec;
    this.L = new Float64Array(this.at + this.n);
    this.R = new Float64Array(this.at + this.n);
    const g = half ? lowpass(half, fc, 7.6, half + 1) : new Float64Array([1]),
      taps = this.at + 1;
    this.h = Array.from({ length: dec }, (_, p) => {
      const q = Float64Array.from({ length: taps }, (_, k) => g[p + (this.at - k) * dec] ?? 0),
        s = q.reduce((a, b) => a + b, 0);
      return q.map((x) => x / s);
    });
  }
  /** 今のブロックを L・R に足し、次のブロックのために空ける */
  flush(L: Float64Array, R: Float64Array): void {
    const { n, dec, h, at, L: X, R: Y } = this;
    if (dec === 1)
      for (let i = 0; i < n; i++) {
        L[i] += X[i];
        R[i] += Y[i];
      }
    else
      for (let m = 0; m < n; m++)
        for (let p = 0; p < dec; p++) {
          const g = h[p];
          let a = 0,
            b = 0;
          for (let k = 0; k <= at; k++) {
            a += g[k] * X[m + k];
            b += g[k] * Y[m + k];
          }
          L[m * dec + p] += a;
          R[m * dec + p] += b;
        }
    X.copyWithin(0, n);
    Y.copyWithin(0, n);
    X.fill(0, at);
    Y.fill(0, at);
  }
  clear(): void {
    this.L.fill(0);
    this.R.fill(0);
  }
}

/**
 * 減っていく振動の集まり。複素数 z を持ち、左 = Re z、右 = Re(z u)。
 * ブロックの中では y[n + 1] = c y[n] + d y[n − 1] で進め、ブロックごとに z を BLOCK サンプルぶん回す
 */
class Partials {
  readonly zr: Float64Array;
  readonly zi: Float64Array;
  private readonly c: Float64Array;
  private readonly d: Float64Array;
  /** 右 = al y[n] + be y[n − 1]、y[−1] = kr Re z + ki Im z */
  private readonly al: Float64Array;
  private readonly be: Float64Array;
  private readonly kr: Float64Array;
  private readonly ki: Float64Array;
  private readonly pr: Float64Array;
  private readonly pi: Float64Array;
  constructor(n: number) {
    const F = () => new Float64Array(n);
    this.zr = F();
    this.zi = F();
    this.c = F();
    this.d = F();
    this.al = F();
    this.be = F();
    this.kr = F();
    this.ki = F();
    this.pr = F();
    this.pi = F();
  }
  /** i 番目を、角周波数 w・減衰率 s、右 ÷ 左 = ur + i ui にする。dec サンプルおきに計算する */
  set(i: number, w: number, s: number, fs: number, dec: number, ur: number, ui: number): void {
    const T = dec / fs,
      e = Math.exp(-s * T),
      a = e * Math.cos(w * T),
      b = e * Math.sin(w * T),
      q = e * e,
      E = Math.exp((-s * BLOCK) / fs);
    this.c[i] = 2 * a;
    this.d[i] = -q;
    this.al[i] = ur + (ui * a) / b;
    this.be[i] = (-ui * q) / b;
    this.kr[i] = a / q;
    this.ki[i] = b / q;
    this.pr[i] = E * Math.cos((w * BLOCK) / fs);
    this.pi[i] = E * Math.sin((w * BLOCK) / fs);
  }
  /** 減衰率だけを ds [1/s] 増やす */
  slow(i: number, ds: number, fs: number, dec: number): void {
    const g = Math.exp((-ds * dec) / fs),
      G = Math.exp((-ds * BLOCK) / fs);
    this.c[i] *= g;
    this.d[i] *= g * g;
    this.be[i] *= g;
    this.kr[i] /= g;
    this.ki[i] /= g;
    this.pr[i] *= G;
    this.pi[i] *= G;
  }
  /** a 番目を、from の b 番目と同じにする */
  copy(a: number, from: Partials, b: number): void {
    this.zr[a] = from.zr[b];
    this.zi[a] = from.zi[b];
    this.c[a] = from.c[b];
    this.d[a] = from.d[b];
    this.al[a] = from.al[b];
    this.be[a] = from.be[b];
    this.kr[a] = from.kr[b];
    this.ki[a] = from.ki[b];
    this.pr[a] = from.pr[b];
    this.pi[a] = from.pi[b];
  }
  /** ix[a..b)（ix がなければ a..b の番号そのもの）を鳴らして、L・R の o から len 点に足す */
  run(ix: Int32Array | null, a: number, b: number, L: Float64Array, R: Float64Array, o: number, len: number): void {
    const { zr, zi, c, d, al, be, kr, ki, pr, pi } = this,
      end = o + len;
    let k = a;
    /* 2 つずつ回す（依存のない計算を並べて速くする） */
    for (; k + 1 < b; k += 2) {
      const p = ix ? ix[k] : k,
        q = ix ? ix[k + 1] : k + 1,
        rp = zr[p],
        ip = zi[p],
        rq = zr[q],
        iq = zi[q],
        cp = c[p],
        dp = d[p],
        ap = al[p],
        bp = be[p],
        cq = c[q],
        dq = d[q],
        aq = al[q],
        bq = be[q];
      let x = rp,
        x1 = rp * kr[p] + ip * ki[p],
        y = rq,
        y1 = rq * kr[q] + iq * ki[q];
      for (let i = o; i < end; i++) {
        L[i] += x + y;
        R[i] += ap * x + bp * x1 + (aq * y + bq * y1);
        const u = cp * x + dp * x1,
          v = cq * y + dq * y1;
        x1 = x;
        x = u;
        y1 = y;
        y = v;
      }
      zr[p] = rp * pr[p] - ip * pi[p];
      zi[p] = rp * pi[p] + ip * pr[p];
      zr[q] = rq * pr[q] - iq * pi[q];
      zi[q] = rq * pi[q] + iq * pr[q];
    }
    if (k < b) {
      const p = ix ? ix[k] : k,
        rp = zr[p],
        ip = zi[p],
        cp = c[p],
        dp = d[p],
        ap = al[p],
        bp = be[p];
      let x = rp,
        x1 = rp * kr[p] + ip * ki[p];
      for (let i = o; i < end; i++) {
        L[i] += x;
        R[i] += ap * x + bp * x1;
        const u = cp * x + dp * x1;
        x1 = x;
        x = u;
      }
      zr[p] = rp * pr[p] - ip * pi[p];
      zi[p] = rp * pi[p] + ip * pr[p];
    }
  }
}

/** 番号の決まったモードのうち、鳴っているものの一覧（帯域ごと） */
class Active {
  readonly ix: Int32Array[];
  readonly n = new Int32Array(NB);
  readonly band: Uint8Array;
  private readonly on: Uint8Array;
  constructor(w: Float64Array, fs: number) {
    this.on = new Uint8Array(w.length);
    this.band = Uint8Array.from(w, (x) => bandOf(x, fs));
    this.ix = BANDS.map((_, b) => new Int32Array(this.band.filter((x) => x === b).length));
  }
  add(p: number): void {
    if (this.on[p]) return;
    this.on[p] = 1;
    const b = this.band[p];
    this.ix[b][this.n[b]++] = p;
  }
  /** keep が false のものを外して、値を 0 にする */
  prune(z: Partials, keep: (p: number) => boolean): void {
    for (let b = 0; b < NB; b++) {
      const ix = this.ix[b];
      let n = 0;
      for (let i = 0; i < this.n[b]; i++) {
        const p = ix[i];
        if (keep(p)) ix[n++] = p;
        else {
          this.on[p] = 0;
          z.zr[p] = z.zi[p] = 0;
        }
      }
      this.n[b] = n;
    }
  }
  get total(): number {
    return this.n.reduce((a, b) => a + b, 0);
  }
}

/** 共鳴を足していく割合（ブロックごと）。打った力で弦が揺れ、その揺れが弦を 1 往復して戻ってくるまでは鳴らない */
const RISE = [0, 0.15, 0.35, 0.35, 0.15];
/** 打っていない弦の共鳴 */
class Ring {
  private readonly z: Partials;
  private readonly act: Active;
  private readonly on: Uint8Array;
  private readonly of: Int32Array[];
  private wait: { h: RingHit; c: number }[] = [];
  constructor(
    private readonly q: RingSpec,
    private readonly fs: number,
    private readonly lag: number,
  ) {
    const { n, w, s, ur, ui, key, rear } = q,
      of: number[][] = Array.from({ length: KEYS }, () => []);
    this.z = new Partials(n);
    this.act = new Active(w, fs);
    this.on = new Uint8Array(n);
    for (let p = 0; p < n; p++) {
      this.z.set(p, w[p], s[p], fs, BANDS[this.act.band[p]].dec, ur[p], ui[p]);
      if (!rear[p]) of[key[p] - KEY_LO].push(p);
    }
    this.of = of.map((x) => Int32Array.from(x));
  }
  damp(key: number, on: boolean): void {
    const { sd } = this.q;
    for (const p of this.of[key - KEY_LO]) {
      if (this.on[p] === +on) continue;
      this.on[p] = +on;
      this.z.slow(p, on ? sd[p] : -sd[p], this.fs, BANDS[this.act.band[p]].dec);
    }
  }
  strike(h: RingHit): void {
    this.wait.push({ h, c: 0 });
  }
  run(U: readonly Upsampler[], th: number): void {
    const { z, act, fs } = this,
      { w, s } = this.q,
      { zr, zi } = z;
    for (const t of this.wait) {
      const { ix, a } = t.h,
        g = RISE[t.c];
      for (let i = 0; g && i < ix.length; i++) {
        const p = ix[i],
          T = (t.c * BLOCK + BANDS[act.band[p]].half - this.lag) / fs,
          e = g * Math.exp(-s[p] * T),
          c = e * Math.cos(w[p] * T),
          d = e * Math.sin(w[p] * T);
        zr[p] += a[2 * i] * c - a[2 * i + 1] * d;
        zi[p] += a[2 * i] * d + a[2 * i + 1] * c;
        act.add(p);
      }
      t.c++;
    }
    this.wait = this.wait.filter((t) => t.c < RISE.length);
    U.forEach((u, b) => {
      z.run(act.ix[b], 0, act.n[b], u.L, u.R, u.at, u.n);
    });
    if (!this.wait.length) act.prune(z, (p) => Math.abs(zr[p]) + Math.abs(zi[p]) >= th);
  }
  reset(): void {
    this.wait = [];
    this.act.prune(this.z, () => false);
  }
  count(): number {
    return this.act.total;
  }
}

/** 打鍵 1 回の音 */
class Voice {
  /** 鳴っているモードの数と、帯域ごとの始まり */
  n = 0;
  b = new Int32Array(NB + 1);
  readonly z: Partials;
  private readonly ih: Float64Array;
  private readonly own: Int16Array;
  private readonly sd: Float64Array;
  private readonly on: Uint8Array;
  /** 打った直後の波形の、次に流す位置 */
  pos = 0;
  /** この打鍵で響板に残る振動（重ねる間だけ別に持つ） */
  tail: { z: Partials; m: Int32Array; b: Int32Array } | null = null;
  constructor(
    readonly h: Hit,
    private readonly fs: number,
    t0: number,
    /** モードの和を鳴らし始める位置（サンプル） */
    private readonly start: number,
    damped: (key: number) => boolean,
  ) {
    const N = h.w.length,
      band = Uint8Array.from(h.w, (w) => bandOf(w, fs));
    this.z = new Partials(N);
    this.ih = new Float64Array(N);
    this.own = new Int16Array(N);
    this.sd = new Float64Array(N);
    this.on = new Uint8Array(N);
    let k = 0;
    for (let b = 0; b < NB; b++) {
      this.b[b] = k;
      const { dec, half } = BANDS[b],
        /* モードを鳴らし始めるブロックの、力の時刻 */
        T = (t0 + half) / fs;
      for (let i = 0; i < N; i++) {
        if (band[i] !== b) continue;
        const e = Math.exp(-h.s[i] * T),
          c = e * Math.cos(h.w[i] * T),
          s = e * Math.sin(h.w[i] * T);
        this.z.set(k, h.w[i], h.s[i], fs, dec, h.ur[i], h.ui[i]);
        this.z.zr[k] = h.ar[i] * c - h.ai[i] * s;
        this.z.zi[k] = h.ar[i] * s + h.ai[i] * c;
        this.ih[k] = h.ih[i];
        this.own[k] = h.own[i];
        this.sd[k] = h.sd[i];
        if (h.sd[i] > 0 && damped(h.own[i])) {
          this.on[k] = 1;
          this.fade(k, h.sd[i], start);
          this.z.slow(k, h.sd[i], fs, dec);
        }
        k++;
      }
    }
    this.b[NB] = this.n = k;
  }
  /** まだ鳴っているか */
  get alive(): boolean {
    return this.n > 0 || this.pos < this.h.wl.length;
  }
  /**
   * モード i の値に、n サンプルの間に減衰率 sd [1/s] で減る分を掛ける。モードの和を鳴らし始める前は z を回さないので、
   * その間にダンパーで減る分を、始める値に入れておくのに使う
   */
  private fade(i: number, sd: number, n: number): void {
    const e = Math.exp((-sd * n) / this.fs);
    this.z.zr[i] *= e;
    this.z.zi[i] *= e;
  }
  /** 鍵 key のダンパーを当てる・離す */
  damp(key: number, on: boolean): void {
    const wait = this.start - this.pos;
    for (let b = 0; b < NB; b++)
      for (let i = this.b[b]; i < this.b[b + 1]; i++) {
        if (this.own[i] !== key || this.on[i] === +on || !this.sd[i]) continue;
        const sd = on ? this.sd[i] : -this.sd[i];
        if (wait > 0) this.fade(i, sd, wait);
        this.z.slow(i, sd, this.fs, BANDS[b].dec);
        this.on[i] = +on;
      }
  }
  /** 駒の力が floor [N] より小さくなったモードを外す */
  prune(floor: number): void {
    const { z, ih, own, sd, on, b } = this,
      { zr, zi } = z,
      f2 = floor * floor;
    let k = 0,
      a = 0;
    for (let q = 0; q < NB; q++) {
      const end = b[q + 1];
      b[q] = k;
      for (let i = a; i < end; i++) {
        if ((zr[i] * zr[i] + zi[i] * zi[i]) * ih[i] < f2) continue;
        if (k !== i) {
          z.copy(k, z, i);
          ih[k] = ih[i];
          own[k] = own[i];
          sd[k] = sd[i];
          on[k] = on[i];
        }
        k++;
      }
      a = end;
    }
    b[NB] = this.n = k;
  }
}

/** 1 台のピアノの、鳴っている音のすべて */
class Sound {
  private voices: Voice[] = [];
  private readonly low: LowCoupling;
  private readonly lowUp: Upsampler;
  private readonly ring: Ring;
  /** 響板のモード: 大きさは左の音圧で持つ */
  private readonly z: Partials;
  private readonly act: Active;
  private readonly g: Float64Array;
  /** 左右の大きいほう ÷ 左 */
  private readonly wide: Float64Array;
  private readonly up: Upsampler[];
  /** 重ねる 2 ブロックの、モードの和の大きさ */
  private readonly rise: Float64Array[];
  private readonly tL = new Float64Array(BLOCK);
  private readonly tR = new Float64Array(BLOCK);
  private readonly start: number;
  private floor = FLOOR;
  /** 今の音の大きさ */
  private env = 0;
  private awake = false;
  private readonly dampers = new Uint8Array(KEYS).fill(1);

  constructor(readonly q: EngineSpec) {
    const { fs, lr, li, rl, half } = q,
      n = li.length;
    this.start = q.len - FADE - BLOCK;
    this.low = new LowCoupling(q.low);
    this.lowUp = new Upsampler(q.low.dec, half, 0.5 / q.low.dec);
    this.ring = new Ring(q.ring, fs, half);
    for (let k = KEY_LO; k <= KEY_HI; k++) this.ring.damp(k, true);
    this.z = new Partials(n);
    this.act = new Active(li, fs);
    this.g = new Float64Array(2 * n);
    this.wide = new Float64Array(n);
    for (let m = 0; m < n; m++) {
      const [a, b, c, d] = rl.map((x) => x[m]),
        p = a * a + b * b + 1e-30,
        ur = (c * a + d * b) / p,
        ui = (d * a - c * b) / p;
      this.z.set(m, li[m], -lr[m], fs, BANDS[this.act.band[m]].dec, ur, ui);
      this.g[2 * m] = 2 * a;
      this.g[2 * m + 1] = 2 * b;
      this.wide[m] = Math.max(1, Math.hypot(ur, ui));
    }
    this.up = BANDS.map((b) => new Upsampler(b.dec, b.half, (b.top + b.stop) / 2));
    this.rise = BANDS.map(({ dec, half: h }) =>
      Float64Array.from({ length: (2 * BLOCK) / dec }, (_, i) => {
        const t = (i * dec + h - BLOCK + 0.5) / FADE;
        return t <= 0 ? 0 : t >= 1 ? 1 : Math.sin((Math.PI / 2) * t) ** 2;
      }),
    );
  }

  damped(key: number): boolean {
    return this.dampers[key - KEY_LO] === 1;
  }
  damp(key: number, on: boolean): void {
    if (this.damped(key) === on) return;
    this.dampers[key - KEY_LO] = +on;
    for (const v of this.voices) v.damp(key, on);
    this.ring.damp(key, on);
    this.low.damp(key, on);
  }

  strike(h: Hit): void {
    this.voices.push(new Voice(h, this.q.fs, this.start - this.q.half, this.start, (k) => this.damped(k)));
    this.low.strike(h.low);
    this.ring.strike(h.ring);
    this.awake = true;
  }

  /** 打鍵 h で響板に残る振動を、モードの和を重ね始めるブロックの値にして用意する */
  private tail(h: Hit): NonNullable<Voice['tail']> {
    const { act, g, wide } = this,
      { lr, li, fs } = this.q,
      th = CUT * this.env,
      I: number[][] = BANDS.map(() => []);
    for (let m = 0; m < li.length; m++)
      if (Math.hypot(g[2 * m], g[2 * m + 1]) * wide[m] * (Math.abs(h.qr[m]) + Math.abs(h.qi[m])) >= th)
        I[act.band[m]].push(m);
    const m = Int32Array.from(I.flat()),
      z = new Partials(m.length),
      b = new Int32Array(NB + 1);
    let k = 0;
    I.forEach((ms, c) => {
      b[c] = k;
      /* 値は、渡し始める 1 サンプル前のもの */
      const T = (BANDS[c].half - BLOCK + 1) / fs;
      for (const q of ms) {
        const e = Math.exp(lr[q] * T),
          x = e * Math.cos(li[q] * T),
          y = e * Math.sin(li[q] * T),
          r = h.qr[q] * x - h.qi[q] * y,
          i = h.qr[q] * y + h.qi[q] * x;
        z.copy(k, this.z, q);
        z.zr[k] = r * g[2 * q] - i * g[2 * q + 1];
        z.zi[k++] = r * g[2 * q + 1] + i * g[2 * q];
      }
    });
    b[NB] = k;
    return { z, m, b };
  }

  /** 打った直後の波形の終わりで、モードの和を重ねていく（2 ブロック） */
  private blend(v: Voice, first: boolean): void {
    const { up, tL, tR, z } = this;
    v.tail ??= this.tail(v.h);
    const t = v.tail;
    up.forEach((u, b) => {
      const W = this.rise[b],
        o = first ? 0 : u.n;
      tL.fill(0, 0, u.n);
      tR.fill(0, 0, u.n);
      v.z.run(null, v.b[b], v.b[b + 1], tL, tR, 0, u.n);
      t.z.run(null, t.b[b], t.b[b + 1], tL, tR, 0, u.n);
      for (let i = 0; i < u.n; i++) {
        u.L[u.at + i] += W[o + i] * tL[i];
        u.R[u.at + i] += W[o + i] * tR[i];
      }
    });
    if (first) return;
    for (let i = 0; i < t.m.length; i++) {
      z.zr[t.m[i]] += t.z.zr[i];
      z.zi[t.m[i]] += t.z.zi[i];
      this.act.add(t.m[i]);
    }
    v.tail = null;
  }

  /** BLOCK サンプルの左右の音を L・R に足す */
  render(L: Float64Array, R: Float64Array): void {
    if (!this.awake) return;
    const { up, z, act, lowUp } = this;
    up.forEach((u, b) => {
      z.run(act.ix[b], 0, act.n[b], u.L, u.R, u.at, u.n);
    });
    let total = 0;
    for (const v of this.voices) {
      const { wl, wr } = v.h,
        p = v.pos;
      if (p < wl.length) {
        for (let i = 0; i < BLOCK; i++) {
          L[i] += wl[p + i];
          R[i] += wr[p + i];
        }
        v.pos += BLOCK;
        if (p >= this.start) this.blend(v, p === this.start);
      } else
        up.forEach((u, b) => {
          v.z.run(null, v.b[b], v.b[b + 1], u.L, u.R, u.at, u.n);
        });
      if (p >= this.start) v.prune(this.floor);
      total += v.n;
    }
    this.low.run(lowUp.L, lowUp.R, lowUp.at, lowUp.n);
    this.low.prune(1e-4 + 1e-3 * this.env);
    lowUp.flush(L, R);
    this.ring.run(up, Math.max(FLOOR, 0.5 * CUT * this.env));
    for (const u of up) u.flush(L, R);
    let top = 0;
    for (let i = 0; i < BLOCK; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(R[i]));
    this.env = Math.max(top, this.env * 0.97);
    const th = CUT * this.env;
    act.prune(z, (m) => (Math.abs(z.zr[m]) + Math.abs(z.zi[m])) * this.wide[m] >= th);
    this.voices = this.voices.filter((v) => v.alive);
    /* 多すぎれば消す下限を上げ、余裕があれば戻す */
    if (total > MAX_MODES) this.floor *= 1.25;
    else if (this.floor > FLOOR) this.floor = Math.max(FLOOR, this.floor * 0.98);
    if (this.env < QUIET && this.voices.every((v) => v.pos >= v.h.wl.length)) this.reset();
  }

  /** すべての音を消す */
  reset(): void {
    this.voices = [];
    this.low.reset();
    this.ring.reset();
    this.act.prune(this.z, () => false);
    for (const u of [...this.up, this.lowUp]) u.clear();
    this.env = 0;
    this.floor = FLOOR;
    this.awake = false;
  }
  get active(): boolean {
    return this.awake;
  }
  count(): number {
    return this.voices.reduce((a, v) => a + v.n, 0) + this.act.total + this.ring.count();
  }
}

/** ピアノを替えたあと、前の音をそのまま鳴らしておく長さと、そのあと消す時定数 [s] */
const HOLD_S = 1.5,
  HOLD_TAU = 0.3;

/** 止めていく音と、今の大きさ・1 サンプルごとの倍率・消し始めるまでのブロック数 */
interface Fading {
  s: Sound;
  a: number;
  k: number;
  hold: number;
}

export class Engine {
  /** 今の音。止めるときは、止めていく音（old）へ移して、空いている（spare）ものに替える */
  private now: Sound | null = null;
  private spare: Sound | null = null;
  private old: Fading[] = [];
  /** 鍵を押しているか・ペダル */
  private readonly held = new Uint8Array(KEYS);
  private pedal = false;
  /** 鳴らした長さ（サンプル）と、鍵ごとの、ダンパーが下りてよくなる位置・離したあと下りるのを待っているか */
  private t = 0;
  private readonly due = new Float64Array(KEYS);
  private readonly wait = new Uint8Array(KEYS);
  /** 計算した 1 ブロックと、次に読む位置 */
  private readonly L = new Float64Array(BLOCK);
  private readonly R = new Float64Array(BLOCK);
  private readonly tL = new Float64Array(BLOCK);
  private readonly tR = new Float64Array(BLOCK);
  private at = BLOCK;

  /** ピアノを替える。前のピアノで鳴っている音は、しばらく自然に減らしてから消す */
  setSpec(q: EngineSpec): void {
    /* 続けて替えたときは、さらに前の音を待たずに消す */
    for (const o of this.old) this.hush(o, 0.05);
    const s = this.now;
    if (s?.active) this.old.push({ s, a: 1, k: Math.exp(-1 / (HOLD_TAU * s.q.fs)), hold: (HOLD_S * s.q.fs) / BLOCK });
    this.now = new Sound(q);
    this.spare = new Sound(q);
    this.dampers();
  }
  /** 止めていく音 o を、時定数 tau [s] より遅くならないように消す */
  private hush(o: Fading, tau: number): void {
    o.hold = 0;
    o.k = Math.min(o.k, Math.exp(-1 / (tau * o.s.q.fs)));
  }

  /** ダンパーが弦に触れているか（鍵を離していて下りるのを待っておらず、ペダルを踏んでいない） */
  damped(key: number): boolean {
    return !this.held[key - KEY_LO] && !this.pedal;
  }
  /** 鍵 key のダンパーを、今の鍵とペダルに合わせる（替える前のピアノの残りの音も） */
  private damper(key: number): void {
    const on = this.damped(key);
    this.now?.damp(key, on);
    for (const o of this.old) if (o.hold > 0) o.s.damp(key, on);
  }
  private dampers(): void {
    for (let k = KEY_LO; k <= KEY_HI; k++) this.damper(k);
  }

  /** 鍵を打つ。h はピアノ id で計算したもの（替える前のピアノの打鍵が残っていれば、前のピアノで鳴らす） */
  strike(h: Hit, id: number): void {
    const k = h.key - KEY_LO;
    this.held[k] = 1;
    this.wait[k] = 0;
    this.due[k] = this.t + DAMPER_WAIT * (this.now?.q.fs ?? 0);
    this.damper(h.key);
    (this.now?.q.id === id ? this.now : this.old.find((o) => o.hold > 0 && o.s.q.id === id)?.s)?.strike(h);
  }
  /**
   * 鍵を離す。打ってから DAMPER_WAIT がたつまでは、ダンパーが下りるのを待つ。contact なら、ダンパーが弦に触れた
   * 時刻として待たずに下ろす（アクションの動きを別に計算しているとき）
   */
  release(key: number, contact = false): void {
    const k = key - KEY_LO;
    if (this.held[k] && !contact && this.t < this.due[k]) {
      this.wait[k] = 1;
      return;
    }
    this.held[k] = this.wait[k] = 0;
    this.damper(key);
  }
  /** 押しているすべての鍵とペダルを離す（ダンパーが下り、鳴っている音は自然に減衰する） */
  releaseAll(): void {
    this.pedal = false;
    for (let k = KEY_LO; k <= KEY_HI; k++) this.release(k);
  }
  /** ペダルを踏む・離す */
  setPedal(on: boolean): void {
    if (on === this.pedal) return;
    this.pedal = on;
    this.dampers();
  }

  /** すべての鍵とペダルを離し、すべての音を止める（時定数 tau [s]） */
  stopAll(tau = 0.08): void {
    this.held.fill(0);
    this.wait.fill(0);
    this.pedal = false;
    for (const o of this.old) this.hush(o, tau);
    this.fade(tau);
    this.dampers();
  }
  /** 鳴っている音を止めていく側へ移す */
  private fade(tau: number): void {
    const s = this.now;
    if (!s?.active) return;
    /* 空いているものがなければ（続けて止めたとき）、最も古い音をここで消して使う */
    const i = this.old.findIndex((o) => o.s.q === s.q),
      next = this.spare ?? (i < 0 ? new Sound(s.q) : this.old.splice(i, 1)[0].s);
    next.reset();
    this.spare = null;
    this.old.push({ s, a: 1, k: Math.exp(-1 / (tau * s.q.fs)), hold: 0 });
    this.now = next;
  }

  /** 回しているモードの数 */
  modeCount(): number {
    return this.now?.count() ?? 0;
  }

  /** 1 ブロックを計算する */
  private block(): void {
    const { L, R } = this;
    for (let k = 0; k < KEYS; k++) if (this.wait[k] && this.t >= this.due[k]) this.release(k + KEY_LO);
    L.fill(0);
    R.fill(0);
    for (const o of this.old) {
      const { tL, tR } = this;
      tL.fill(0);
      tR.fill(0);
      o.s.render(tL, tR);
      for (let i = 0; i < BLOCK; i++) {
        L[i] += o.a * tL[i];
        R[i] += o.a * tR[i];
        if (o.hold <= 0) o.a *= o.k;
      }
      o.hold--;
    }
    this.old = this.old.filter((o) => {
      if (o.a > 1e-5 && o.s.active) return true;
      o.s.reset();
      if (this.now?.q === o.s.q) this.spare = o.s;
      return false;
    });
    this.now?.render(L, R);
    this.at = 0;
  }

  /** out[off] から len サンプルを書く（上書き）。左を out、右を outR に書く */
  render(out: Float32Array | Float64Array, off: number, len: number, outR?: Float32Array | Float64Array): void {
    for (let i = 0; i < len; ) {
      if (this.at === BLOCK) this.block();
      const n = Math.min(len - i, BLOCK - this.at);
      for (let j = 0; j < n; j++) {
        out[off + i + j] = this.L[this.at + j];
        if (outR) outR[off + i + j] = this.R[this.at + j];
      }
      this.at += n;
      this.t += n;
      i += n;
    }
  }
}
