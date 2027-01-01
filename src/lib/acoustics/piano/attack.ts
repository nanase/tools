/**
 * 打鍵 1 回で、音を出すスレッドへ渡す値を求める（DOM に依存しない。計算用の Worker で使う）。
 * 弦のモードの力と、衝突の間の力・全体の揺れの力を響板の応答に通して、次の 4 つに分ける:
 * 打った直後の波形、その後も鳴る弦のモードの音圧、響板に残る振動、低い側の計算（low.ts）へ渡す力と始めの値
 */
import { fft, ifft, plan } from '@lib/dsp/fft';
import { type BoardSound, FADE, firGain } from './board';
import { type LowHit, type LowSpec, lowSpec } from './low';
import { damperRate, type Piano, type Strike } from './model';
import { Resonance, type RingHit } from './resonance';
import { KEY_LO } from './strings';

const W2 = 2 * Math.PI;
/** 鳴らす弦のモードの下限: 力の大きさ [N] と、打った時点で最も大きいモードに対する比（−70 dB） */
export const FLOOR = 2e-6;
const REL = 3e-4;
/** 響板への力に入れない弦のモードの、最も大きいモードに対する比 */
const SMALL = 3e-4;
/** 全体の揺れの大きさの基準の速さ [m/s] */
const V_REF = 3.2;
/** 低い側が受け持つ響板のモードのうち、残る振動を高い側の計算で補うものの下限 [Hz]。これより下は、低い側だけで足りる */
const PATCH = 900;

/** 打鍵 1 回で渡す値 */
export interface Hit {
  key: number;
  /** 打った直後の左右の音圧 */
  wl: Float32Array;
  wr: Float32Array;
  /** 弦のモード: 角周波数・減衰率・左の音圧の複素振幅（打った時刻）・右 ÷ 左・(力 ÷ 左の音圧)²・持ち主の鍵・ダンパーの減衰率 */
  w: Float64Array;
  s: Float64Array;
  ar: Float64Array;
  ai: Float64Array;
  ur: Float64Array;
  ui: Float64Array;
  ih: Float64Array;
  own: Int16Array;
  sd: Float64Array;
  /** 響板のモードの大きさ（力の時刻 len − FADE − half での値） */
  qr: Float64Array;
  qi: Float64Array;
  low: LowHit;
  ring: RingHit;
}
/** Hit を別のスレッドへ渡すときに、コピーせずに移すもの */
export const hitBuffers = (h: Hit): ArrayBuffer[] =>
  [
    ...[h.wl, h.wr, h.w, h.s, h.ar, h.ai, h.ur, h.ui, h.ih, h.own, h.sd, h.qr, h.qi],
    ...[h.low.ix, h.low.x, h.low.e, h.ring.ix, h.ring.a],
  ].map((a) => a.buffer as ArrayBuffer);

/** まとめた弦のモード: 角周波数・減衰率・力の複素振幅の半分 */
type Group = [w: number, s: number, fr: number, fi: number];
interface Modes {
  n: number;
  w: ArrayLike<number>;
  s: ArrayLike<number>;
  fr: ArrayLike<number>;
  fi: ArrayLike<number>;
}
/** 周波数の近いモードをまとめる（響板のモードの揺れを求めるときだけ使う。まとめた和は、時間がたつほど元の和とずれる） */
function merge({ n, w, s, fr, fi }: Modes): Group[] {
  const I = Array.from({ length: n }, (_, i) => i).sort((a, b) => w[a] - w[b]),
    g: Group[] = [];
  for (const i of I) {
    const l = g[g.length - 1];
    if (l && w[i] < l[0] * 1.0015 && Math.abs(s[i] - l[1]) < 2) {
      l[2] += fr[i] / 2;
      l[3] += fi[i] / 2;
    } else g.push([w[i], s[i], fr[i] / 2, fi[i] / 2]);
  }
  const top = g.reduce((t, x) => Math.max(t, Math.hypot(x[2], x[3])), 0);
  return g.filter((x) => Math.hypot(x[2], x[3]) > top * SMALL);
}

/** 大きさ 1 の全体の揺れ: 響板のモードの大きさと、打った直後の左右の波形 */
interface Thump {
  r: Float64Array;
  i: Float64Array;
  l: Float64Array;
  rt: Float64Array;
  /** 力の形 */
  force: Float64Array;
}

export class Attack {
  readonly low: LowSpec;
  readonly ring: Resonance;
  private readonly unit: Thump;
  /** 力の時刻: 響板のモードの和と弦のモードへ渡し始めるとき、力の列の長さ */
  private readonly qt: number;
  private readonly fe: number;
  /** 高い部分音の力のうち低い側へ渡す割合。打った時刻の 1 から、qt の 0 までなめらかに下げる */
  private readonly keep: Float64Array;

  constructor(
    readonly P: Piano,
    readonly B: BoardSound,
  ) {
    const { fs, len, filters } = B;
    this.low = lowSpec(P, B.lowBoard(), fs, len, (key, q) => damperRate(P.keys[key - KEY_LO], q));
    this.ring = new Resonance(P, B);
    this.qt = len - FADE - filters.half;
    this.fe = this.qt + FADE + (filters.down.length - 1) / 2;
    this.keep = Float64Array.from({ length: this.qt }, (_, t) => Math.cos((Math.PI * t) / (2 * this.qt)) ** 2);
    this.unit = this.thump();
  }

  private thump(): Thump {
    const { B, qt } = this,
      { n, fs, len, lr, li, er, ei, d } = B,
      nb = Math.round(d.tb * 1e-3 * fs),
      b0 = Math.round(d.t0 * fs),
      u = Float64Array.from({ length: nb }, (_, t) => Math.sin((Math.PI * t) / nb) ** 2),
      r = new Float64Array(n),
      i = new Float64Array(n),
      force = new Float64Array(len);
    force.set(u, b0);
    for (let m = 0; m < n; m++) {
      const g = d.pu[m] / fs;
      let x = 0,
        y = 0;
      for (let t = 0; t < nb; t++) {
        const z = x * er[m] - y * ei[m];
        y = x * ei[m] + y * er[m];
        x = z + g * u[t];
      }
      const T = (qt - b0 - nb) / fs,
        e = Math.exp(lr[m] * T),
        c = e * Math.cos(li[m] * T),
        s = e * Math.sin(li[m] * T);
      r[m] = x * c - y * s;
      i[m] = x * s + y * c;
    }
    const h = B.thump(),
      p = plan(h.re.length),
      { re, im } = p;
    re.fill(0);
    im.fill(0);
    re.set(force);
    fft(p);
    for (let j = 0; j < re.length; j++) {
      const a = re[j],
        b = im[j];
      re[j] = a * h.re[j] - b * h.im[j];
      im[j] = a * h.im[j] + b * h.re[j];
    }
    ifft(p);
    return { r, i, l: re.slice(0, len), rt: im.slice(0, len), force };
  }

  /**
   * 打鍵 S の値を求める。v は速さ [m/s]、free は鍵のダンパーが上がっているか、noise は鍵の底に当たる揺れの大きさ（1 が標準）
   */
  hit(S: Strike, v: number, free: (key: number) => boolean, noise = 1): Hit {
    const { B, qt, unit } = this,
      { fs, len } = B,
      { msg, contact } = S,
      k = msg.key - KEY_LO,
      lo = msg.low,
      amp = noise * (v / V_REF) ** B.d.a,
      high: Modes = { n: msg.N, w: msg.w, s: msg.s, fr: msg.fr, fi: msg.fi },
      deep: Modes = {
        n: lo.length,
        w: lo.map((o) => o.w),
        s: lo.map((o) => o.s),
        fr: lo.map((o) => o.fr),
        fi: lo.map((o) => o.fi),
      },
      /* 力: 駒（ずれの分）・縁（ハンマーの力の反作用）・全体の揺れ */
      A = new Float64Array(len),
      H = new Float64Array(len),
      U = unit.force.map((x) => amp * x),
      over = Math.round(1 / (contact.dtF * fs));
    A.set(msg.att.subarray(0, len));
    for (let t = 0; t < contact.force.length && t < over * len; t++)
      H[Math.floor(t / over)] += (contact.force[t] * S.struck) / over;
    const /* F: 駒の力のすべて、G: そのうち低い側へ渡す分 */
      x = this.swing(high),
      y = this.swing(deep),
      F = A.map((a, t) => a + x[t] + y[t]),
      G = A.map((a, t) => a + x[t] * (this.keep[t] ?? 0) + y[t]),
      { low, push } = this.start(k, S, this.corrected(k, G), H, U),
      end = Math.min(qt, Math.max(1, msg.att.length, Math.ceil(contact.force.length / over))),
      { qr, qi } = this.board(k, merge(high), merge(deep), A, H, end, amp, low.e),
      { wl, wr } = this.early(k, F, H, push, amp);
    return {
      key: msg.key,
      wl,
      wr,
      ...this.strings(S),
      qr,
      qi,
      low: { key: msg.key, ...low },
      ring: this.ring.hit(msg, A, H, unit.force, amp, free),
    };
  }

  /** 減っていく振動の和を、力の列にする */
  private swing({ n, w, s, fr, fi }: Modes): Float64Array {
    const { fs, len } = this.B,
      F = new Float64Array(len);
    let top = 0;
    for (let i = 0; i < n; i++) top = Math.max(top, Math.hypot(fr[i], fi[i]));
    for (let i = 0; i < n; i++) {
      if (Math.hypot(fr[i], fi[i]) < SMALL * top) continue;
      /* y[t + 1] = c y[t] + d y[t − 1] */
      const e = Math.exp(-s[i] / fs),
        a = e * Math.cos(w[i] / fs),
        b = e * Math.sin(w[i] / fs),
        c = 2 * a,
        d = -e * e;
      let y0 = fr[i],
        y1 = fr[i] * a - fi[i] * b;
      for (let t = 0; t < this.fe; t++) {
        F[t] += y0;
        const y = c * y1 + d * y0;
        y0 = y1;
        y1 = y;
      }
    }
    return F;
  }

  /**
   * 響板に残る振動: 力の時刻 qt での、モードの大きさ。力のうち弦のモードの分は式で、ほかは end まで 1 サンプルずつ足す。
   * 低い側（low.ts）が受け持つモードでは、そこで実際に残る振動を、渡した力 e から求めて引く。高い部分音の力のうち低い側から
   * 外した分と、間引きのフィルタの境目の近くで足りない分・折り返した分が、これで埋まる
   */
  private board(
    k: number,
    high: readonly Group[],
    deep: readonly Group[],
    A: Float64Array,
    H: Float64Array,
    end: number,
    amp: number,
    push: Float64Array,
  ): { qr: Float64Array; qi: Float64Array } {
    const { B, qt, unit } = this,
      { n, fs, lr, li, er, ei, share, d } = B,
      [pr, pi] = B.gain(k),
      pb = d.pb[k],
      pe = d.pe[k],
      { dec } = B.filters,
      qr = new Float64Array(n),
      qi = new Float64Array(n),
      gs = [...high, ...deep],
      /* 弦のモードの 1 サンプルぶんの回転と、力の複素振幅。力は 1 サンプルずつ足すので、その足し算の和を使う */
      C = Float64Array.from(gs, ([w, s]) => Math.exp(-s / fs) * Math.cos(w / fs)),
      S = Float64Array.from(gs, ([w, s]) => Math.exp(-s / fs) * Math.sin(w / fs)),
      R = Float64Array.from(gs, (g) => g[2] / fs),
      I = Float64Array.from(gs, (g) => g[3] / fs),
      /* 渡すまでに 80 dB より小さくなるモードは省く */
      gone = (Math.log(1e-4) * fs) / Math.max(1, qt - end);
    for (let m = 0; m < n; m++) {
      const own = 1 - share[m],
        low = own > 1e-3;
      if (lr[m] < gone || (low && li[m] < W2 * PATCH)) continue;
      let sr = 0,
        si = 0;
      for (let g = 0; g < C.length; g++) {
        const x = C[g] - er[m],
          y1 = S[g] - ei[m],
          y2 = -S[g] - ei[m],
          /* 低い部分音の力は、渡し終えた後も低い側が押し続ける */
          q = g < high.length ? 1 : share[m],
          d1 = q / (x * x + y1 * y1),
          d2 = q / (x * x + y2 * y2);
        sr += (R[g] * x + I[g] * y1) * d1 + (R[g] * x - I[g] * y2) * d2;
        si += (I[g] * x - R[g] * y1) * d1 - (I[g] * x + R[g] * y2) * d2;
      }
      let r = pi[m] * si - pr[m] * sr,
        i = -(pr[m] * si + pi[m] * sr);
      const a0 = pr[m] / fs,
        a1 = pi[m] / fs,
        b0 = pe[m] / fs;
      for (let t = 0; t < end; t++) {
        const z = r * er[m] - i * ei[m];
        i = r * ei[m] + i * er[m] + a1 * A[t];
        r = z + a0 * A[t] + b0 * H[t];
      }
      /* T サンプル後の値 */
      const turn = (T: number): [number, number] => {
          const e = Math.exp((lr[m] * T) / fs);
          return [e * Math.cos((li[m] * T) / fs), e * Math.sin((li[m] * T) / fs)];
        },
        [c, s] = turn(qt - end);
      qr[m] = r * c - i * s + amp * unit.r[m];
      qi[m] = r * s + i * c + amp * unit.i[m];
      if (!low) continue;
      /* 低い側に残る振動を引く */
      const J = push.length / 3,
        [c1, s1] = turn(dec),
        [c2, s2] = turn(qt - 1 - (J - 1) * dec);
      r = 0;
      i = 0;
      for (let j = 0; j < J; j++) {
        const z = r * c1 - i * s1;
        i = r * s1 + i * c1;
        r = z + pb[m] * push[3 * j] + pe[m] * push[3 * j + 1] + d.pu[m] * push[3 * j + 2];
      }
      qr[m] -= own * (r * c2 - i * s2);
      qi[m] -= own * (r * s2 + i * c2);
    }
    return { qr, qi };
  }

  /** 駒の力 G に、鍵 k の補正を掛ける（低い側へ渡すもと） */
  private corrected(k: number, G: Float64Array): Float64Array {
    const cor = this.B.correction(k),
      p = plan(cor.re.length),
      { re, im } = p;
    re.fill(0);
    im.fill(0);
    re.set(G);
    fft(p);
    for (let i = 0; i < re.length; i++) {
      const a = re[i],
        b = im[i];
      re[i] = a * cor.re[i] - b * cor.im[i];
      im[i] = a * cor.im[i] + b * cor.re[i];
    }
    ifft(p);
    const o = re.slice(0, this.B.len);
    o.fill(0, this.fe);
    return o;
  }

  /** 打った直後の左右の波形。駒・縁の力と全体の揺れの音から、低い側が出す分（push の力による音）を引く */
  private early(
    k: number,
    F: Float64Array,
    H: Float64Array,
    push: readonly [Float64Array, Float64Array, Float64Array],
    amp: number,
  ): { wl: Float32Array; wr: Float32Array } {
    const { B, unit } = this,
      { len } = B,
      [h, g] = B.early(k),
      low = B.lowSound(k, ...push),
      N = h.re.length,
      p = plan(N),
      { re, im } = p;
    re.fill(0);
    im.fill(0);
    re.set(F);
    im.set(H);
    fft(p);
    const sr = new Float64Array(N),
      si = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const j = i ? N - i : 0,
        fr = (re[i] + re[j]) / 2,
        fi = (im[i] - im[j]) / 2,
        xr = (im[i] + im[j]) / 2,
        xi = (re[j] - re[i]) / 2;
      sr[i] = fr * h.re[i] - fi * h.im[i] + xr * g.re[i] - xi * g.im[i];
      si[i] = fr * h.im[i] + fi * h.re[i] + xr * g.im[i] + xi * g.re[i];
    }
    re.set(sr);
    im.set(si);
    ifft(p);
    const wl = new Float32Array(len),
      wr = new Float32Array(len);
    for (let t = 0; t < len; t++) {
      /* 終わりは小さくしていき、モードの和を鳴らす側で大きくしていく */
      const u = (t - (len - FADE) + 0.5) / FADE,
        a = u > 0 ? Math.cos((Math.PI / 2) * u) ** 2 : 1;
      wl[t] = a * (re[t] - low[2 * t] + amp * unit.l[t]);
      wr[t] = a * (im[t] - low[2 * t + 1] + amp * unit.rt[t]);
    }
    return { wl, wr };
  }

  /** 打った直後の後も鳴らす弦のモードの、左右の音圧 */
  private strings({ msg }: Strike): Pick<Hit, 'w' | 's' | 'ar' | 'ai' | 'ur' | 'ui' | 'ih' | 'own' | 'sd'> {
    const { B } = this,
      k = msg.key - KEY_LO,
      size = (i: number) => Math.hypot(msg.fr[i], msg.fi[i]);
    let top = 0;
    for (let i = 0; i < msg.N; i++) top = Math.max(top, size(i));
    const lim = Math.max(FLOOR, REL * top),
      I = Array.from({ length: msg.N }, (_, i) => i).filter((i) => msg.w[i] <= 0.95 * Math.PI * B.fs && size(i) >= lim),
      F = () => new Float64Array(I.length),
      o = {
        w: Float64Array.from(I, (i) => msg.w[i]),
        s: Float64Array.from(I, (i) => msg.s[i]),
        ar: F(),
        ai: F(),
        ur: F(),
        ui: F(),
        ih: F(),
        own: Int16Array.from(I, (i) => msg.own[i]),
        sd: Float64Array.from(I, (i) => msg.sd[i]),
      },
      h = new Float64Array(4);
    I.forEach((i, n) => {
      B.at(k, msg.w[i], msg.s[i], h, 0);
      const [a, b, c, d] = h,
        q = a * a + b * b + 1e-30;
      o.ar[n] = msg.fr[i] * a - msg.fi[i] * b;
      o.ai[n] = msg.fr[i] * b + msg.fi[i] * a;
      o.ur[n] = (c * a + d * b) / q;
      o.ui[n] = (d * a - c * b) / q;
      o.ih[n] = 1 / q;
    });
    return o;
  }

  /**
   * 低い側へ渡す、弦の始めの値と、そのほかの力（low。間引きのフィルタを通した値。低い部分音は弦の側が自分で押すので引く）と、
   * 低い側で響板を押す駒の力のすべて・縁の力・駒の力のうち低い部分音の分（push [N]）
   */
  private start(
    k: number,
    { msg }: Strike,
    bridge: Float64Array,
    H: Float64Array,
    U: Float64Array,
  ): { low: Pick<LowHit, 'ix' | 'x' | 'e'>; push: [Float64Array, Float64Array, Float64Array] } {
    const { B, low } = this,
      { fs, len } = B,
      { dec, down } = B.filters,
      { steps } = low,
      half = (down.length - 1) / 2,
      n = msg.low.length,
      ix = new Int32Array(n),
      x = new Float64Array(2 * n),
      self = new Float64Array(steps),
      own = new Float64Array(len / dec),
      pe = new Float64Array(len / dec);
    let miss = 0;
    msg.low.forEach((o, i) => {
      const [cr, ci] = B.corAt(k, o.w),
        g = firGain(down, o.w / fs),
        h = dec / fs,
        e = Math.exp(-o.s * h),
        c = e * Math.cos(o.w * h),
        d = e * Math.sin(o.w * h);
      let r = o.fr * cr - o.fi * ci,
        q = o.fr * ci + o.fi * cr;
      ix[i] = low.base[k] + o.n * low.ns[k] + o.j;
      x[2 * i] = r;
      x[2 * i + 1] = q;
      miss += r * (1 - g);
      for (let j = 0; j < own.length; j++) {
        own[j] += r;
        if (j < steps) self[j] += g * r;
        const z = r * c - q * d;
        q = r * d + q * c;
        r = z;
      }
    });
    const e = new Float64Array(3 * steps);
    [bridge, H, U].forEach((a, c) => {
      for (let j = 0; j < steps; j++) {
        let s = 0;
        for (let i = 0; i <= 2 * half; i++) s += down[i] * (a[dec * j + i - half] ?? 0);
        e[3 * j + c] = ((s - (c ? 0 : self[j])) * dec) / fs;
      }
    });
    e[0] -= (miss * dec) / fs / 2;
    const pb = own.slice();
    for (let j = 0; j < steps; j++) {
      pb[j] += (e[3 * j] * fs) / dec;
      pe[j] = (e[3 * j + 1] * fs) / dec;
    }
    return { low: { ix, x, e }, push: [pb, pe, own] };
  }
}
