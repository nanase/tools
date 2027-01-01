/**
 * 打っていない弦の共鳴（DOM に依存しない）。鳴れる弦（ダンパーの上がった弦）の STRING_TOP より高い部分音と、駒より先の
 * 余りの部分（アリコート）を、いつも持っておき、打鍵のたびに「打った力で動いた駒が与える分」を足す。
 * 打った音とほぼ同じ高さの弦は、打鍵の側（model.ts の結合したモード）が受け持つ
 */
import { fft, plan } from '@lib/dsp/fft';
import type { BoardSound } from './board';
import { STRING_TOP } from './low';
import { bridgeAdmittance, damperRate, endLoss, NO_DAMPER, type Piano, type StrikeMsg } from './model';
import { KEY_LO, KEYS } from './strings';

const W2 = 2 * Math.PI;
/** 持っておく部分音の上限 [Hz] */
const F_TOP = 8000;
/** ダンパーのない鍵の共鳴の倍率（実物の単音に合わせた値。4 dB） */
const TREBLE = 10 ** (4 / 20);
/** 駒より先の部分を鳴らす鍵の下限と、その長さ [m] の表（[鍵, 長さ]）、部分音の数 */
const REAR_LO = 71,
  REAR_LEN: readonly [number, number][] = [
    [71, 0.165],
    [80, 0.12],
    [108, 0.05],
  ],
  REAR_N = 11;
/** 打鍵の側が受け持つ、打った部分音との差 [Hz] と、それを使う周波数の上限 [Hz] */
const NEAR = 2.5,
  NEAR_TOP = 5000;
/** 力のスペクトルの長さ */
const NF = 4096;
/** 離れた部分音から受ける分をまとめて求める区切りと、1 つずつ求める範囲 [Hz] */
const CELL = 40,
  CLOSE = 240;

const hash = (a: number) => {
    let h = Math.imul(a ^ 0x9e3779b9, 0x5bd1e995);
    h ^= h >>> 15;
    h = Math.imul(h, 0x27d4eb2d);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  },
  gauss = (a: number) => Math.sqrt(-2 * Math.log(hash(a) + 1e-9)) * Math.cos(W2 * hash(a + 7777));

/** 音を出すスレッドが使う値（弦 1 本の部分音 1 つずつ） */
export interface RingSpec {
  n: number;
  key: Int16Array;
  /** 1 なら駒より先の部分（ダンパーで止まらない） */
  rear: Uint8Array;
  /** 角周波数 [rad/s]・減衰率 [1/s]・ダンパーが下りたときに増える減衰率 [1/s] */
  w: Float64Array;
  s: Float64Array;
  sd: Float64Array;
  /** 右の音圧 ÷ 左の音圧 */
  ur: Float64Array;
  ui: Float64Array;
}
/** 打鍵 1 回で足す分: 部分音の番号と、左の音圧の複素振幅 */
export interface RingHit {
  ix: Int32Array;
  a: Float64Array;
}

type Cx = [number, number];
const mul = (a: Cx, b: Cx): Cx => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  div = (a: Cx, b: Cx): Cx => {
    const q = b[0] * b[0] + b[1] * b[1];
    return [(a[0] * b[0] + a[1] * b[1]) / q, (a[1] * b[0] - a[0] * b[1]) / q];
  };

/** 弦の部分音 1 つ */
interface Line {
  key: number;
  rear: number;
  w: number;
  s: number;
  /** 駒の動きに対する力の留数 */
  r: Cx;
  sd: number;
}

/**
 * 1 つの部分音の弦 1〜3 本（極 −s + iw、2T/L = g）を駒のアドミタンス y で結び、固有の極と、駒の動きに対する力の留数を求める。
 * 極は Π(x − z_i) + h Σ_i Π_{j≠i}(x − z_j) = 0（h = y g / 2）の根を、Durand–Kerner 法で解く
 */
function unison(strings: readonly { w: number; s: number }[], g: number, y: Cx): { p: Cx; r: Cx }[] {
  const n = strings.length,
    wc = strings.reduce((a, x) => a + x.w, 0) / n,
    h: Cx = [(y[0] * g) / 2, (y[1] * g) / 2],
    z = strings.map((x): Cx => [-x.s, x.w - wc]),
    p = z.map((x, i): Cx => [x[0] - (h[0] * (i + 0.5) * 2) / n, x[1] - h[1] + (i - (n - 1) / 2) * 0.01]),
    sub = (a: Cx, b: Cx): Cx => [a[0] - b[0], a[1] - b[1]];
  for (let it = 0; it < 80; it++)
    for (let i = 0; i < n; i++) {
      const x = p[i];
      let all: Cx = [1, 0],
        sum: Cx = [0, 0],
        q: Cx = [1, 0];
      for (let j = 0; j < n; j++) {
        let b: Cx = [1, 0];
        for (let k = 0; k < n; k++) if (k !== j) b = mul(b, sub(x, z[k]));
        sum = [sum[0] + b[0], sum[1] + b[1]];
        all = mul(all, sub(x, z[j]));
        if (j !== i) q = mul(q, sub(x, p[j]));
      }
      if (Math.hypot(q[0], q[1]) < 1e-12) {
        p[i] = [x[0], x[1] + 0.003];
        continue;
      }
      const t = mul(h, sum);
      p[i] = sub(x, div([all[0] + t[0], all[1] + t[1]], q));
    }
  const out = p.map((x) => {
      /* 留数 = −(g/2) (Σ 1/(x − z))² ÷ Σ 1/(x − z)² */
      let a: Cx = [0, 0],
        b: Cx = [0, 0];
      for (const q of z) {
        const e = div([1, 0], [x[0] - q[0], x[1] - q[1] + 1e-9]),
          e2 = mul(e, e);
        a = [a[0] + e[0], a[1] + e[1]];
        b = [b[0] + e2[0], b[1] + e2[1]];
      }
      const r = div(mul(a, a), b);
      return { p: [x[0], x[1] + wc] as Cx, r: [(-g / 2) * r[0], (-g / 2) * r[1]] as Cx };
    }),
    top = Math.max(...out.map((o) => Math.hypot(o.r[0], o.r[1])));
  return out.filter((o) => Math.hypot(o.r[0], o.r[1]) > top * 0.06);
}

/** 実数の波形 2 本のスペクトル（1 本目の実部・虚部、2 本目の実部・虚部。bin 0〜NF/2 − 1） */
function spectrum2(a: Float64Array, b: Float64Array): Float64Array {
  const p = plan(NF),
    o = new Float64Array(2 * NF + 8);
  p.re.fill(0);
  p.im.fill(0);
  p.re.set(a);
  p.im.set(b);
  fft(p);
  const { re, im } = p;
  for (let i = 0; i < NF / 2; i++) {
    const j = i ? NF - i : 0;
    o[4 * i] = (re[i] + re[j]) / 2;
    o[4 * i + 1] = (im[i] - im[j]) / 2;
    o[4 * i + 2] = (im[i] + im[j]) / 2;
    o[4 * i + 3] = (re[j] - re[i]) / 2;
  }
  return o;
}

export class Resonance {
  readonly spec: RingSpec;
  /** 駒の動き → 左の音圧 */
  private readonly gr: Float64Array;
  private readonly gi: Float64Array;
  /** 高さの順の番号と、区切りごとの減衰率の平均 */
  private readonly ord: Int32Array;
  private readonly mean: Float64Array;
  /** 打つ鍵ごとの、駒・縁から弦の付け根までのアドミタンス。全体の揺れの分は 1 つ */
  private readonly paths: (Float32Array | null)[] = Array(KEYS).fill(null);
  private readonly shake: Float32Array;
  /** 大きさ 1 の全体の揺れのスペクトル */
  private unit: Float64Array | null = null;

  constructor(
    P: Piano,
    private readonly B: BoardSound,
  ) {
    const Q: Line[] = [],
      rearLen = (key: number) => {
        const i = key < REAR_LEN[1][0] ? 0 : 1,
          [k0, a] = REAR_LEN[i],
          [k1, b] = REAR_LEN[i + 1];
        return a + ((b - a) * (key - k0)) / (k1 - k0);
      };
    P.keys.forEach((q, k) => {
      const { s } = q,
        key = k + KEY_LO,
        push = (strings: { w: number; s: number }[], g: number, rear: number, sd: number, gain: number): void => {
          const y = bridgeAdmittance(B.d, k, k, strings.reduce((a, x) => a + x.w, 0) / strings.length);
          for (const o of unison(strings, g, [y[0] * endLoss(key), y[1]]))
            Q.push({ key, rear, w: o.p[1], s: Math.max(0.05, -o.p[0]), r: [o.r[0] * gain, o.r[1] * gain], sd });
        };
      for (let i = 0; i < q.N && q.w[0][i] <= W2 * F_TOP; i++)
        if (q.w[0][i] >= W2 * STRING_TOP)
          push(
            q.w.map((w, j) => ({ w: w[i], s: q.sg[j][i] })),
            (2 * s.T) / s.L,
            0,
            damperRate(q, i + 1),
            key >= NO_DAMPER ? TREBLE : 1,
          );
      if (key < REAR_LO) return;
      const L = rearLen(key) * Math.exp(0.02 * gauss(k * 31)),
        c = Math.sqrt(s.T / s.mu),
        b = s.B * (s.L / L) ** 2,
        ref = P.keys[80];
      for (let n = 1; n <= REAR_N; n++) {
        const strings = Array.from({ length: s.ns }, (_, j) => {
          const w = ((Math.PI * n * c) / (L * Math.exp(0.003 * gauss(k * 31 + j + 1)))) * Math.sqrt(1 + b * n * n);
          return { w, s: ref.sg[0][0] * Math.max(1, w / ref.w[0][0]) };
        });
        if (strings[0].w > W2 * F_TOP) break;
        push(strings, (2 * s.T) / L, 1, 0, 1);
      }
    });
    const n = Q.length,
      o = new Float64Array(4),
      F = () => new Float64Array(n);
    this.gr = F();
    this.gi = F();
    const ur = F(),
      ui = F();
    Q.forEach((x, p) => {
      B.exact(x.key - KEY_LO, x.w, x.s, o);
      const [a, b, c, d] = o,
        q = a * a + b * b + 1e-30;
      this.gr[p] = 2 * (x.r[0] * a - x.r[1] * b);
      this.gi[p] = 2 * (x.r[0] * b + x.r[1] * a);
      ur[p] = (c * a + d * b) / q;
      ui[p] = (d * a - c * b) / q;
    });
    this.spec = {
      n,
      key: Int16Array.from(Q, (x) => x.key),
      rear: Uint8Array.from(Q, (x) => x.rear),
      w: Float64Array.from(Q, (x) => x.w),
      s: Float64Array.from(Q, (x) => x.s),
      sd: Float64Array.from(Q, (x) => x.sd),
      ur,
      ui,
    };
    const { w, s } = this.spec;
    this.ord = Int32Array.from({ length: n }, (_, i) => i).sort((x, y) => w[x] - w[y]);
    const cells = Math.ceil(w[this.ord[n - 1]] / (W2 * CELL)) + 2,
      sum = new Float64Array(cells),
      num = new Float64Array(cells);
    for (let p = 0; p < n; p++) {
      const g = Math.floor(w[p] / (W2 * CELL));
      sum[g] += s[p];
      num[g]++;
    }
    this.mean = sum.map((x, i) => (num[i] ? x / num[i] : 2));
    this.shake = this.project([B.d.pu]);
  }

  /**
   * 響板のモードの値 src の点を押したときの、すべての弦の付け根の速さ（アドミタンス）。
   * 弦 1 本につき、src の数 × (実部, 虚部)
   */
  private project(src: readonly ArrayLike<number>[]): Float32Array {
    const { d } = this.B,
      { n, key, w, s } = this.spec,
      c = 2 * src.length,
      o = new Float32Array(c * n),
      M = d.n,
      w2 = Float64Array.from(d.f, (f) => (W2 * f) ** 2),
      e2 = w2.map((x, m) => x * d.eta[m]),
      [a, b] = [src[0], src[1] ?? null];
    for (let p = 0; p < n; p++) {
      const t = d.pb[key[p] - KEY_LO],
        wp = w[p],
        sp = -s[p],
        x0 = sp * sp - wp * wp,
        y0 = 2 * sp * wp;
      let r0 = 0,
        i0 = 0,
        r1 = 0,
        i1 = 0;
      for (let m = 0; m < M; m++) {
        /* 極 μ = −s + iw での速度のアドミタンス μ/(μ² + ω²(1 + iη)) */
        const x = x0 + w2[m],
          y = y0 + e2[m],
          g = t[m] / (x * x + y * y),
          re = g * (sp * x + wp * y),
          im = g * (wp * x - sp * y);
        r0 += a[m] * re;
        i0 += a[m] * im;
        if (b) {
          r1 += b[m] * re;
          i1 += b[m] * im;
        }
      }
      o[c * p] = r0;
      o[c * p + 1] = i0;
      if (b) {
        o[c * p + 2] = r1;
        o[c * p + 3] = i1;
      }
    }
    return o;
  }

  /** 鍵 k（0 から）を打つ点（駒・縁）から、すべての弦の付け根まで */
  path(k: number): Float32Array {
    const hit = this.paths[k];
    if (hit) return hit;
    const o = this.project([this.B.d.pb[k], this.B.d.pe[k]]);
    this.paths[k] = o;
    return o;
  }

  /**
   * 打鍵 1 回で足す分。A・H は駒・縁の力のずれの分、U は大きさ 1 の全体の揺れの力（amp 倍で使う。いつも同じ波形を渡す）、free はその鍵のダンパーが
   * 上がっているか
   */
  hit(
    msg: StrikeMsg,
    A: Float64Array,
    H: Float64Array,
    U: Float64Array,
    amp: number,
    free: (key: number) => boolean,
  ): RingHit {
    const k = msg.key - KEY_LO,
      Y = this.path(k),
      { n, w, s, key, rear } = this.spec,
      { ord, mean, shake, gr, gi } = this,
      { fs } = this.B,
      X = spectrum2(A, H);
    this.unit ??= spectrum2(U, U);
    const V = this.unit,
      on = Array.from({ length: KEYS }, (_, j) => j === k || free(j + KEY_LO)),
      df = (W2 * fs) / NF,
      ix: number[] = [],
      a: number[] = [];
    let top = 0;
    for (let i = 0; i < msg.N; i++) top = Math.max(top, Math.hypot(msg.fr[i], msg.fi[i]));
    const J = Array.from({ length: msg.N }, (_, i) => i)
        .filter((i) => Math.hypot(msg.fr[i], msg.fi[i]) > top * 1e-3)
        .sort((x, y) => msg.w[x] - msg.w[y]),
      nj = J.length,
      mw = Float64Array.from(J, (i) => msg.w[i]),
      ms = Float64Array.from(J, (i) => msg.s[i]),
      mr = Float64Array.from(J, (i) => msg.fr[i] / 2),
      mi = Float64Array.from(J, (i) => msg.fi[i] / 2),
      S = [0, 0],
      /** 打った部分音 a〜b が、極 −sp + i wp の弦へ与える分。x0 より近いものは、打った音に埋もれるので入れない */
      sum = (wp: number, sp: number, from: number, to: number, x0: number): void => {
        let fr = 0,
          fi = 0;
        for (let q = from; q < to; q++) {
          const y = wp - mw[q];
          if (Math.abs(y) < x0) continue;
          const x = ms[q] - sp,
            d = 1 / (x * x + y * y);
          fr += (mr[q] * x + mi[q] * y) * d;
          fi += (mi[q] * x - mr[q] * y) * d;
        }
        S[0] = fr;
        S[1] = fi;
      },
      /* 離れた部分音から受ける分は高さに対してなめらかなので、区切りの 4 点で求めて 3 次式で補う */
      G = new Float64Array(8),
      cw = W2 * CELL;
    let cell = -1,
      q0 = 0,
      q1 = 0;
    const enter = (c: number): void => {
        cell = c;
        const mid = (c + 0.5) * cw,
          sg = mean[c];
        q0 = 0;
        while (q0 < nj && mw[q0] < mid - W2 * CLOSE) q0++;
        q1 = q0;
        while (q1 < nj && mw[q1] <= mid + W2 * CLOSE) q1++;
        for (let g = 0; g < 4; g++) {
          const x = (c + g / 3) * cw;
          sum(x, sg, 0, q0, 0);
          let [r, i] = S;
          sum(x, sg, q1, nj, 0);
          r += S[0];
          i += S[1];
          for (let q = 0; q < nj; q++) {
            const u = ms[q] - sg,
              y = x + mw[q],
              d = 1 / (u * u + y * y);
            r += (mr[q] * u - mi[q] * y) * d;
            i += (-mi[q] * u - mr[q] * y) * d;
          }
          G[2 * g] = r;
          G[2 * g + 1] = i;
        }
      },
      near = (wp: number): boolean => {
        for (let q = q0; q < q1; q++) if (Math.abs(mw[q] - wp) < W2 * NEAR) return true;
        return false;
      };
    for (let z = 0; z < n; z++) {
      const p = ord[z],
        j = key[p] - KEY_LO,
        wp = w[p],
        sp = s[p];
      if (!rear[p] && (!on[j] || j === k)) continue;
      const c = Math.floor(wp / cw);
      if (c !== cell) enter(c);
      if (!rear[p] && wp < W2 * NEAR_TOP && near(wp)) continue;
      const x = (wp / cw - cell) * 3,
        l0 = -((x - 1) * (x - 2) * (x - 3)) / 6,
        l1 = (x * (x - 2) * (x - 3)) / 2,
        l2 = -(x * (x - 1) * (x - 3)) / 2,
        l3 = (x * (x - 1) * (x - 2)) / 6;
      sum(wp, sp, q0, q1, W2 * (rear[p] || wp > W2 * NEAR_TOP ? 25 : 6));
      const u = wp / df,
        b = Math.floor(u),
        v = u - b,
        L = (q: number, T: Float64Array) => (T[q + 4 * b] * (1 - v) + T[q + 4 * b + 4] * v) / fs,
        fr = S[0] + l0 * G[0] + l1 * G[2] + l2 * G[4] + l3 * G[6] + L(0, X),
        fi = S[1] + l0 * G[1] + l1 * G[3] + l2 * G[5] + l3 * G[7] + L(1, X),
        hr = L(2, X),
        hi = L(3, X),
        tr = amp * L(0, V),
        ti = amp * L(1, V),
        e = 4 * p,
        zr = shake[2 * p],
        zi = shake[2 * p + 1],
        vr = fr * Y[e] - fi * Y[e + 1] + hr * Y[e + 2] - hi * Y[e + 3] + tr * zr - ti * zi,
        vi = fr * Y[e + 1] + fi * Y[e] + hr * Y[e + 3] + hi * Y[e + 2] + tr * zi + ti * zr;
      ix.push(p);
      a.push(vr * gr[p] - vi * gi[p], vr * gi[p] + vi * gr[p]);
    }
    return { ix: Int32Array.from(ix), a: Float64Array.from(a) };
  }
}
