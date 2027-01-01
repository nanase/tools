/**
 * 打鍵 1 回で、音を出すスレッドへ渡す値を求める（DOM に依存しない。計算用の Worker で使う）。
 * 弦のモードの力と、衝突の間の力・全体の揺れの力を響板の応答に通して、次の 4 つに分ける:
 * 打った直後の波形、その後も鳴る弦のモードの音圧、響板に残る振動、低い側の計算（low.ts）へ渡す力と始めの値
 */
import { fft, ifft, plan } from '@lib/dsp/fft';
import { type BoardSound, FADE, firGain } from './board';
import { BOARD_TOP, fadeSteps, type LowHit, type LowSpec, lowSpec, STRING_TOP } from './low';
import { damperRate, type Piano, type Strike } from './model';
import { Resonance, type RingHit } from './resonance';
import { KEY_LO, KEYS } from './strings';

const W2 = 2 * Math.PI;
/** 鳴らす弦のモードの下限: 力の大きさ [N] と、打った時点で最も大きいモードに対する比（−70 dB） */
export const FLOOR = 2e-6;
const REL = 3e-4;
/** 全体の揺れの大きさの基準の速さ [m/s] */
const V_REF = 3.2;
/** 高い部分音に揺らされていた低い弦の分を差し引く範囲 [Hz] */
const PULL = 250;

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
    ...[h.low.ix, h.low.x, h.low.e, h.low.sub, h.low.si, h.low.sx, h.ring.ix, h.ring.a],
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
/** 周波数の近いモードをまとめる（響板からは区別できない） */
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
  return g.filter((x) => Math.hypot(x[2], x[3]) > top * 3e-4);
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

/** (h/2) coth((x + iy) h/2): 間隔 h の力の列が、1 つの極に作る定常の揺れ */
function steady(x: number, y: number, h: number): [number, number] {
  const e = Math.exp(x * h),
    c = e * Math.cos(y * h),
    s = e * Math.sin(y * h),
    d = (c - 1) ** 2 + s * s;
  return [((h / 2) * (c * c - 1 + s * s)) / d, (-h * s) / d];
}

export class Attack {
  readonly low: LowSpec;
  readonly ring: Resonance;
  private readonly unit: Thump;
  /** 力の時刻: 響板のモードの和と弦のモードへ渡し始めるとき、力の列の長さ */
  private readonly qt: number;
  private readonly fe: number;
  /** 渡すときの、1 回ごとの増え方 */
  private readonly fade: Float64Array;

  constructor(
    readonly P: Piano,
    readonly B: BoardSound,
  ) {
    const { fs, len, filters } = B,
      n = fadeSteps(filters.dec),
      u = (i: number) => Math.sin((Math.PI / 2 / n) * i) ** 2;
    this.low = lowSpec(P, B.lowBoard(), fs, len, (key, q) => damperRate(P.keys[key - KEY_LO], q));
    this.ring = new Resonance(P, B);
    this.qt = len - FADE - filters.half;
    this.fe = this.qt + FADE + (filters.down.length - 1) / 2;
    this.fade = Float64Array.from({ length: n }, (_, i) => u(i + 1) - u(i));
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
    const { B, qt, fe, unit } = this,
      { fs, len } = B,
      { msg, contact } = S,
      k = msg.key - KEY_LO,
      lo = msg.low,
      amp = noise * (v / V_REF) ** B.d.a,
      high = merge({ n: msg.N, w: msg.w, s: msg.s, fr: msg.fr, fi: msg.fi }),
      deep = merge({
        n: lo.length,
        w: lo.map((o) => o.w),
        s: lo.map((o) => o.s),
        fr: lo.map((o) => o.fr),
        fi: lo.map((o) => o.fi),
      }),
      /* 力: 駒（ずれの分）・縁（ハンマーの力の反作用）・全体の揺れ */
      A = new Float64Array(len),
      H = new Float64Array(len),
      U = unit.force.map((x) => amp * x),
      over = Math.round(1 / (contact.dtF * fs));
    A.set(msg.att.subarray(0, len));
    for (let t = 0; t < contact.force.length && t < over * len; t++)
      H[Math.floor(t / over)] += (contact.force[t] * S.struck) / over;
    const end = Math.min(qt, Math.max(1, msg.att.length, Math.ceil(contact.force.length / over))),
      { qr, qi } = this.board(k, [...high, ...deep], A, H, end, amp),
      /* F: 駒の力のすべて、G: 低い部分音のうち、間引きのフィルタで減る分 */
      F = A.slice(),
      G = new Float64Array(len);
    F.fill(0, fe);
    for (const g of high) this.swing(F, g, 1);
    for (const g of deep) {
      this.swing(F, g, 1);
      this.swing(G, g, 1 - firGain(B.filters.down, g[0] / fs));
    }
    const { wl, wr, bridge } = this.early(k, F, G, H, amp);
    return {
      key: msg.key,
      wl,
      wr,
      ...this.strings(S),
      qr,
      qi,
      low: {
        key: msg.key,
        ...this.start(k, S, bridge, H, U),
        sub: this.pushed(k, high),
        ...this.pulled(k, high, free),
      },
      ring: this.ring.hit(msg, A, H, unit.force, amp, free),
    };
  }

  /** 減っていく振動 g を、力の列 F に足す */
  private swing(F: Float64Array, [w, s, fr, fi]: Group, gain: number): void {
    const { fs } = this.B,
      e = Math.exp(-s / fs),
      c = e * Math.cos(w / fs),
      d = e * Math.sin(w / fs);
    let r = fr * gain,
      q = fi * gain;
    for (let t = 0; t < this.fe; t++) {
      F[t] += 2 * r;
      const z = r * c - q * d;
      q = r * d + q * c;
      r = z;
    }
  }

  /** 響板に残る振動: 力の時刻 qt での、モードの大きさ。力のうち弦のモードの分は式で、ほかは end まで 1 サンプルずつ足す */
  private board(
    k: number,
    gs: readonly Group[],
    A: Float64Array,
    H: Float64Array,
    end: number,
    amp: number,
  ): { qr: Float64Array; qi: Float64Array } {
    const { B, qt, unit } = this,
      { n, fs, lr, li, er, ei, share, d } = B,
      [pr, pi] = B.gain(k),
      pe = d.pe[k],
      qr = new Float64Array(n),
      qi = new Float64Array(n),
      [W, S, R, I] = [0, 1, 2, 3].map((c) => Float64Array.from(gs, (g) => g[c])),
      /* 渡すまでに 80 dB より小さくなるモードは省く */
      gone = (Math.log(1e-4) * fs) / Math.max(1, qt - end);
    for (let m = 0; m < n; m++) {
      if (lr[m] < gone || Math.abs(share[m]) < 1e-3) continue;
      let sr = 0,
        si = 0;
      for (let g = 0; g < W.length; g++) {
        const x = -lr[m] - S[g],
          y1 = W[g] - li[m],
          y2 = -W[g] - li[m],
          d1 = 1 / (x * x + y1 * y1),
          d2 = 1 / (x * x + y2 * y2);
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
      const T = (qt - end) / fs,
        e = Math.exp(lr[m] * T),
        c = e * Math.cos(li[m] * T),
        s = e * Math.sin(li[m] * T);
      qr[m] = share[m] * (r * c - i * s + amp * unit.r[m]);
      qi[m] = share[m] * (r * s + i * c + amp * unit.i[m]);
    }
    return { qr, qi };
  }

  /** 打った直後の左右の波形と、補正を掛けた駒の力（低い側へ渡すもと） */
  private early(
    k: number,
    F: Float64Array,
    G: Float64Array,
    H: Float64Array,
    amp: number,
  ): { wl: Float32Array; wr: Float32Array; bridge: Float64Array } {
    const { B, unit } = this,
      { len } = B,
      [h, l, g] = B.early(k),
      cor = B.correction(k),
      N = h.re.length,
      p = plan(N),
      { re, im } = p,
      load = (a: Float64Array, b: Float64Array | null): void => {
        re.fill(0);
        im.fill(0);
        re.set(a);
        if (b) im.set(b);
        fft(p);
      };
    load(G, null);
    const gr = re.slice(),
      gi = im.slice();
    load(F, H);
    const sr = new Float64Array(N),
      si = new Float64Array(N),
      br = new Float64Array(N),
      bi = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const j = i ? N - i : 0,
        fr = (re[i] + re[j]) / 2,
        fi = (im[i] - im[j]) / 2,
        xr = (im[i] + im[j]) / 2,
        xi = (re[j] - re[i]) / 2;
      sr[i] = fr * h.re[i] - fi * h.im[i] + xr * g.re[i] - xi * g.im[i] - (gr[i] * l.re[i] - gi[i] * l.im[i]);
      si[i] = fr * h.im[i] + fi * h.re[i] + xr * g.im[i] + xi * g.re[i] - (gr[i] * l.im[i] + gi[i] * l.re[i]);
      br[i] = fr * cor.re[i] - fi * cor.im[i];
      bi[i] = fr * cor.im[i] + fi * cor.re[i];
    }
    re.set(br);
    im.set(bi);
    ifft(p);
    const bridge = re.slice(0, len);
    bridge.fill(0, this.fe);
    re.set(sr);
    im.set(si);
    ifft(p);
    const wl = new Float32Array(len),
      wr = new Float32Array(len);
    for (let t = 0; t < len; t++) {
      /* 終わりは小さくしていき、モードの和を鳴らす側で大きくしていく */
      const u = (t - (len - FADE) + 0.5) / FADE,
        a = u > 0 ? Math.cos((Math.PI / 2) * u) ** 2 : 1;
      wl[t] = a * (re[t] + amp * unit.l[t]);
      wr[t] = a * (im[t] + amp * unit.rt[t]);
    }
    return { wl, wr, bridge };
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

  /** 低い側へ渡す、弦の始めの値と、そのほかの力（間引きのフィルタを通した値。低い部分音は弦の側が自分で押すので引く） */
  private start(
    k: number,
    { msg }: Strike,
    bridge: Float64Array,
    H: Float64Array,
    U: Float64Array,
  ): Pick<LowHit, 'ix' | 'x' | 'e'> {
    const { B, low } = this,
      { fs } = B,
      { dec, down } = B.filters,
      { steps } = low,
      half = (down.length - 1) / 2,
      n = msg.low.length,
      ix = new Int32Array(n),
      x = new Float64Array(2 * n),
      self = new Float64Array(steps);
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
      for (let j = 0; j < steps; j++) {
        self[j] += g * r;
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
        e[3 * j + c] = ((s - (c ? 0 : self[j])) * dec * (j === steps - 1 ? 0.5 : 1)) / fs;
      }
    });
    e[0] -= (miss * dec) / fs / 2;
    return { ix, x, e };
  }

  /** 高い部分音の力（補正と間引きのフィルタを通したもの） */
  private passed(k: number, [w, , fr, fi]: Group): [number, number] {
    const { B } = this,
      a = firGain(B.filters.down, w / B.fs),
      [cr, ci] = B.corAt(k, w);
    return [a * (fr * cr - fi * ci), a * (fr * ci + fi * cr)];
  }

  /** 力を渡し終えたときに差し引く、高い部分音が低い側の響板に作っていた定常の揺れ */
  private pushed(k: number, high: readonly Group[]): Float64Array {
    const { B, low, qt, fade } = this,
      { lr, li, d } = B,
      pb = d.pb[k],
      { M } = low,
      h = low.dec / B.fs,
      o = new Float64Array(2 * fade.length * M);
    for (const g of high) {
      const [w, s] = g,
        [xr, xi] = this.passed(k, g);
      if (Math.hypot(xr, xi) < 1e-4) continue;
      const T = qt / B.fs + h,
        D = Math.exp(-s * T),
        C = D * Math.cos(w * T),
        Q = D * Math.sin(w * T),
        e = Math.exp(-s * h),
        c = e * Math.cos(w * h);
      for (const sg of [1, -1]) {
        const r0 = xr * C - xi * Q,
          i0 = sg * (xr * Q + xi * C),
          v = sg * e * Math.sin(w * h);
        for (let m = 0; m < M; m++) {
          const [a, b] = steady(-s - lr[m], sg * w - li[m], h);
          let r = pb[m] * (r0 * a - i0 * b),
            q = pb[m] * (r0 * b + i0 * a);
          for (let j = 0; j < fade.length; j++) {
            const p = 2 * (M * j + m);
            o[p] += fade[j] * r;
            o[p + 1] += fade[j] * q;
            const z = r * c - q * v;
            q = r * v + q * c;
            r = z;
          }
        }
      }
    }
    return o;
  }

  /** 同じく、高い部分音に揺らされていた低い弦の分。境目（STRING_TOP）に近い組だけが大きい */
  private pulled(k: number, high: readonly Group[], free: (key: number) => boolean): Pick<LowHit, 'si' | 'sx'> {
    const { B, low, qt, fade } = this,
      { lr, li, d } = B,
      { M, base } = low,
      h = low.dec / B.fs,
      edge = W2 * STRING_TOP,
      near = high.filter((g) => g[0] > edge && g[0] < W2 * (BOARD_TOP + 100) && Math.hypot(g[2], g[3]) > 1e-3),
      si: number[] = [],
      rows: Float64Array[] = [];
    /* 高い部分音ごとの、響板のモードの変位 */
    const Z = near.map((g) => {
      const [w, s] = g,
        [xr, xi] = this.passed(k, g),
        o = new Float64Array(2 * M);
      for (let m = 0; m < M; m++) {
        const [ar, ai] = steady(-s - lr[m], w - li[m], h),
          [br, bi] = steady(-s - lr[m], -w - li[m], h),
          q = d.pb[k][m] / (2 * li[m]),
          dr = (ar - br) * q,
          di = (ai + bi) * q;
        o[2 * m] = xr * di + xi * dr;
        o[2 * m + 1] = xi * di - xr * dr;
      }
      return o;
    });
    for (let q = 0; near.length && q < KEYS; q++) {
      if (q !== k && !free(q + KEY_LO)) continue;
      let a = base[q + 1];
      while (a > base[q] && low.w[a - 1] > edge - W2 * PULL) a--;
      if (a === base[q + 1]) continue;
      const u = Z.map((z) => {
        let r = 0,
          i = 0;
        for (let m = 0; m < M; m++) {
          r += d.pb[q][m] * z[2 * m];
          i += d.pb[q][m] * z[2 * m + 1];
        }
        return [r, i];
      });
      for (let i = a; i < base[q + 1]; i++) {
        const o = new Float64Array(2 * fade.length);
        let any = false;
        near.forEach(([w, s], c) => {
          if (Math.abs(w - low.w[i]) > W2 * PULL) return;
          any = true;
          /* 引くのは、次の回の力を加える前の値 */
          const [x, b] = steady(low.s[i] - s, w - low.w[i], h),
            e0 = x - h / 2,
            g = low.kick[i] / h,
            ur = g * u[c][1],
            ui = -g * u[c][0],
            T = qt / B.fs + 2 * h,
            D = Math.exp(-s * T),
            C = D * Math.cos(w * T),
            Q = D * Math.sin(w * T),
            vr = ur * e0 - ui * b,
            vi = ur * b + ui * e0,
            e = Math.exp(-s * h),
            cc = e * Math.cos(w * h),
            ss = e * Math.sin(w * h);
          let r = vr * C - vi * Q,
            y = vr * Q + vi * C;
          for (let j = 0; j < fade.length; j++) {
            o[2 * j] += fade[j] * r;
            o[2 * j + 1] += fade[j] * y;
            const z = r * cc - y * ss;
            y = r * ss + y * cc;
            r = z;
          }
        });
        if (!any) continue;
        si.push(i);
        rows.push(o);
      }
    }
    const n = si.length,
      sx = new Float64Array(2 * fade.length * n);
    rows.forEach((o, i) => {
      for (let j = 0; j < fade.length; j++) {
        sx[2 * (j * n + i)] = o[2 * j];
        sx[2 * (j * n + i) + 1] = o[2 * j + 1];
      }
    });
    return { si: Int32Array.from(si), sx };
  }
}
