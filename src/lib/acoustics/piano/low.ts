/**
 * 低い周波数での弦と響板の連成（DOM に依存しない）。弦の部分音（STRING_TOP より下）と響板のモード（BOARD_TOP より下）を、
 * 駒で互いに影響し合う形で動かす。ダンパーの上がった弦は、打っていなくてもここで共鳴する。
 * 周波数が低いので、dec サンプルに 1 回だけ計算する。
 *
 * 弦の部分音は複素数 X（実部 = 駒を押す力）、響板のモードは複素数 z（2 Re(z·r) = 左右の音圧、Im z / ω = 変位）で持つ。
 * 1 回の計算は「駒の変位から力を求めて両方に加える → それぞれを自由に揺らす」。力は変位だけで決まるので、
 * 減衰がなければエネルギーは保たれる
 */
import type { Piano } from './model';
import { KEY_LO, KEYS } from './strings';

/** ここで動かす弦の部分音と響板のモードの上限 [Hz] */
export const STRING_TOP = 1050,
  BOARD_TOP = 1400;
/** 計算の間隔の上限を決める周波数 [Hz]（1 秒あたりの計算の回数の下限） */
const RATE_MIN = 2900;
/** 打鍵の力を渡す終わりで、高い側の計算と重ねる長さ（サンプル） */
const FADE = 128;
/** ダンパーが下りた弦が響板に与える負荷を求めるときの、弦の減衰率 [1/s] */
const DAMPED_RATE = 60;
/** 響板への負荷に入れる弦の部分音の上限 [Hz] */
const LOAD_TOP = 2200;
/** 動かさない響板のモードを、駒のたわみやすさとして足すときの上限 [Hz] */
export const STATIC_TOP = 4000;

const W2 = 2 * Math.PI;

/** 何サンプルに 1 回計算するか（2 の累乗） */
export function decimation(fs: number): number {
  let d = 16;
  while (fs / d < RATE_MIN) d >>= 1;
  return d;
}
/**
 * 打鍵 1 回で力を渡す回数（len は打った直後の応答の長さ）と、そのうち高い側の計算と重ねる回数。
 * 結果のあいだを補うフィルタで 8 回ぶん遅れるので、その分だけ早く終える
 */
export const hitSteps = (len: number, dec: number): number => len / dec - 7;
export const fadeSteps = (dec: number): number => FADE / dec;

/** 打鍵 1 回で、低い側へ渡すもの */
export interface LowHit {
  key: number;
  /** 打った弦の部分音の番号と、打った時刻での値 */
  ix: Int32Array;
  x: Float64Array;
  /** 駒・縁・全体の揺れの力 [N·s]（1 回ごと） */
  e: Float64Array;
  /** 最後の fadeSteps 回で差し引く、高い部分音による響板の定常の揺れ */
  sub: Float64Array;
  /** 同じく、高い部分音に揺らされていた弦の番号と、差し引く値（回 × 弦） */
  si: Int32Array;
  sx: Float64Array;
}

/** 響板の側で要る値（board.ts の BoardTable から取る） */
export interface LowBoard {
  /** モードの極（実部・虚部） [1/s] */
  lr: Float64Array;
  li: Float64Array;
  /** モードの速さ → 左右の音圧（左の実部・虚部、右の実部・虚部） */
  rl: readonly Float64Array[];
  /** 鍵ごとの駒・縁のモードの値と、全体の揺れのモードの値 */
  pb: readonly Float32Array[];
  pe: readonly Float32Array[];
  pu: Float32Array;
  /** ここで動かさないモードが出す分 */
  rest: RestFir;
}

/** 鍵の力から、ここで動かすモードのほかに出る音。本数 n・長さ len の左右の FIR を、鍵ごとに混ぜる */
export interface RestFir {
  n: number;
  len: number;
  /** 鍵ごとの混ぜ方（鍵 × 本） */
  mix: Float64Array;
  /** 本ごとの左・右の応答 */
  fir: Float64Array;
}

/** 計算に使う値の組。計算用の Worker で作り、音を出すスレッドへ渡す */
export interface LowSpec {
  fs: number;
  dec: number;
  steps: number;
  /** 弦の部分音の数と響板のモードの数 */
  n: number;
  M: number;
  /** 鍵ごとの部分音の始まりの番号（KEYS + 1 個）と弦の本数 */
  base: Int32Array;
  ns: Int32Array;
  /** 部分音の角周波数・減衰率 */
  w: Float64Array;
  s: Float64Array;
  /** 1 回ぶんの回転（ダンパーが上がっているとき・下りているとき）と、変位から受ける力 */
  cr: Float64Array;
  ci: Float64Array;
  dr: Float64Array;
  di: Float64Array;
  kick: Float64Array;
  /** 計算の間隔の粗さで、ゆっくりした動きに余分な力が出ないようにする値 */
  gN: Float64Array;
  /** ここで動かさないモードによる、駒のたわみやすさ [m/N] */
  cs: Float64Array;
  /** 響板の極と放射 */
  lr: Float64Array;
  li: Float64Array;
  rl: Float64Array[];
  /** 鍵ごとの駒・縁のモードの値と、全体の揺れのモードの値 */
  pb: Float32Array[];
  pe: Float32Array[];
  pu: Float32Array;
  /** ダンパーの下りた弦が鍵ごとに響板へ与える負荷と、いつも動かさない高い部分音の負荷 */
  load: Float64Array[];
  load0: Float64Array;
  rest: RestFir;
}

/**
 * 鍵 k の弦が響板のモードに与える負荷 −pb² Z(iω)/2。ここで動かす部分音の分（ダンパーが下りて動かさないときだけ使う）を返し、
 * 動かさない高い部分音の分は load0 へ足す
 */
export function stringLoad(P: Piano, B: Pick<LowBoard, 'li' | 'pb'>, k: number, load0: Float64Array): Float64Array {
  const M = load0.length / 2,
    q = P.keys[k],
    g = (2 * q.s.T) / q.s.L,
    hasDamper = k + KEY_LO < 90,
    o = new Float64Array(2 * M);
  for (let m = 0; m < M; m++) {
    const w = B.li[m],
      p2 = -0.5 * B.pb[k][m] ** 2;
    let ar = 0,
      ai = 0,
      hr = 0,
      hi = 0;
    for (let j = 0; j < q.s.ns; j++)
      for (let i = 0; i < q.N && q.w[j][i] < W2 * LOAD_TOP; i++) {
        const low = q.w[0][i] < W2 * STRING_TOP,
          x = q.w[j][i] ** 2 - w * w,
          y = 2 * (q.sg[j][i] + (low || hasDamper ? DAMPED_RATE : 0)) * w,
          d = (g * w) / (x * x + y * y);
        if (low) {
          ar += d * y;
          ai += d * x;
        } else {
          hr += d * y;
          hi += d * x;
        }
      }
    o[2 * m] = p2 * ar;
    o[2 * m + 1] = p2 * ai;
    /* ダンパーのある鍵の高い部分音は、ダンパーの状態で変わるので、抵抗の分は入れない */
    load0[2 * m] += hasDamper ? 0 : p2 * hr;
    load0[2 * m + 1] += p2 * hi;
  }
  return o;
}

/** ここで動かさないモードと計算の間隔の粗さで足りない、鍵 k の駒のたわみやすさ [m/N] */
function compliance(B: LowBoard, k: number, M: number, h: number): number {
  let c = 0;
  for (let m = 0; m < B.li.length && B.li[m] < W2 * STATIC_TOP; m++) {
    const w = B.li[m],
      s = 1 / (w * w);
    c += B.pb[k][m] ** 2 * (m < M ? s - h / (2 * w * Math.tan((w * h) / 2)) : s);
  }
  return c;
}

/**
 * 計算に使う値を作る。len は打った直後の応答の長さ（サンプル）、damp はダンパーが触れたときに、鍵 key の部分音 n に
 * 足す減衰率 [1/s]
 */
export function lowSpec(
  P: Piano,
  B: LowBoard,
  fs: number,
  len: number,
  damp: (key: number, n: number) => number,
): LowSpec {
  const dec = decimation(fs),
    h = dec / fs,
    base = new Int32Array(KEYS + 1),
    ns = Int32Array.from(P.keys, (q) => q.s.ns),
    gN = new Float64Array(KEYS),
    F = () => new Float64Array(base[KEYS]);
  let M = 0;
  while (M < B.li.length && B.li[M] < W2 * BOARD_TOP) M++;
  P.keys.forEach((q, k) => {
    let i = 0;
    while (i < q.N && q.w[0][i] < W2 * STRING_TOP) i++;
    base[k + 1] = base[k] + i * ns[k];
  });
  const o = { w: F(), s: F(), cr: F(), ci: F(), dr: F(), di: F(), kick: F() };
  P.keys.forEach((q, k) => {
    const g = (2 * q.s.T) / q.s.L;
    for (let a = base[k]; a < base[k + 1]; a++) {
      const i = Math.floor((a - base[k]) / ns[k]),
        j = (a - base[k]) % ns[k],
        w = q.w[j][i],
        s = q.sg[j][i],
        e = Math.exp(-s * h),
        ed = Math.exp(-(s + damp(k + KEY_LO, i + 1)) * h),
        c = Math.cos(w * h),
        v = Math.sin(w * h),
        x = (w * h) / 2;
      o.w[a] = w;
      o.s[a] = s;
      o.cr[a] = e * c;
      o.ci[a] = e * v;
      o.dr[a] = ed * c;
      o.di[a] = ed * v;
      o.kick[a] = h * g * w;
      gN[k] += (g * x) / Math.tan(x);
    }
  });
  const load0 = new Float64Array(2 * M);
  return {
    fs,
    dec,
    steps: hitSteps(len, dec),
    n: base[KEYS],
    M,
    base,
    ns,
    ...o,
    gN,
    cs: Float64Array.from(P.keys, (_, k) => compliance(B, k, M, h)),
    lr: B.lr.slice(0, M),
    li: B.li.slice(0, M),
    rl: B.rl.map((x) => x.slice(0, M)),
    pb: B.pb.map((x) => x.slice(0, M)),
    pe: B.pe.map((x) => x.slice(0, M)),
    pu: B.pu.slice(0, M),
    load: P.keys.map((_, k) => stringLoad(P, B, k, load0)),
    load0,
    rest: B.rest,
  };
}

/** 打っている途中の打鍵と、渡した回数 */
interface Pending {
  h: LowHit;
  j: number;
}

export class LowCoupling {
  private readonly h: number;
  private readonly fade: number;
  /* 弦と響板の値 */
  private readonly xr: Float64Array;
  private readonly xi: Float64Array;
  private readonly zr: Float64Array;
  private readonly zi: Float64Array;
  /* 響板: 1 回ぶんの回転、変位、力 */
  private readonly br: Float64Array;
  private readonly bi: Float64Array;
  private readonly y: Float64Array;
  private readonly f: Float64Array;
  private readonly total: Float64Array;
  private readonly hist: Float64Array[];
  private readonly c: Float64Array;
  private hp = 0;
  private readonly damped = new Uint8Array(KEYS).fill(1);
  /** ダンパーが下りた後も、揺れが小さくなるまで動かす鍵 */
  private readonly live = new Uint8Array(KEYS);
  private readonly on = new Int32Array(KEYS);
  private non = 0;
  private hits: Pending[] = [];
  private dirty = true;
  private awake = false;

  constructor(private readonly q: LowSpec) {
    this.h = q.dec / q.fs;
    this.fade = fadeSteps(q.dec);
    this.hist = Array.from({ length: q.rest.n }, () => new Float64Array(2 * q.rest.len));
    this.c = new Float64Array(q.rest.n);
    this.xr = new Float64Array(q.n);
    this.xi = new Float64Array(q.n);
    const G = () => new Float64Array(q.M);
    this.zr = G();
    this.zi = G();
    this.br = G();
    this.bi = G();
    this.y = G();
    this.f = G();
    this.total = new Float64Array(2 * q.M);
  }

  /** 鍵 key のダンパーを下ろす（on）か上げる */
  damp(key: number, on: boolean): void {
    const k = key - KEY_LO;
    if (this.damped[k] === +on) return;
    /* ダンパーが下りた弦は、打っていなくても揺れが小さくなるまで動かす。外すと揺れの値が残り、次に上がったときに鳴り出す */
    if (on && !this.live[k])
      for (let i = this.q.base[k]; i < this.q.base[k + 1]; i++)
        if (this.xr[i] || this.xi[i]) {
          this.live[k] = 1;
          break;
        }
    this.damped[k] = +on;
    this.dirty = true;
  }

  strike(h: LowHit): void {
    this.hits.push({ h, j: 0 });
    for (let i = 0; i < h.ix.length; i++) {
      this.xr[h.ix[i]] += h.x[2 * i];
      this.xi[h.ix[i]] += h.x[2 * i + 1];
    }
    this.live[h.key - KEY_LO] = 1;
    this.dirty = true;
    this.awake = true;
  }

  /** 動かす鍵を選び、ダンパーの下りた弦の負荷を入れた響板のモードの回転を決め直す */
  private setup(): void {
    const { h, total } = this,
      { M, lr, li, base, load } = this.q;
    this.non = 0;
    total.set(this.q.load0);
    for (let k = 0; k < KEYS; k++) {
      if (base[k + 1] === base[k]) continue;
      if (!this.damped[k] || this.live[k]) this.on[this.non++] = k;
      else for (let i = 0; i < 2 * M; i++) total[i] += load[k][i];
    }
    for (let m = 0; m < M; m++) {
      const e = Math.exp((lr[m] + total[2 * m]) * h),
        a = (li[m] + total[2 * m + 1]) * h;
      this.br[m] = e * Math.cos(a);
      this.bi[m] = e * Math.sin(a);
    }
    this.dirty = false;
  }

  /** 1 本の鍵の弦を 1 回進め、駒が響板を押す力を f へ足す */
  private strings(k: number): void {
    const { y, f, xr, xi, h, q } = this,
      { M, kick } = q,
      p = q.pb[k],
      a = q.base[k],
      b = q.base[k + 1],
      cr = this.damped[k] ? q.dr : q.cr,
      ci = this.damped[k] ? q.di : q.ci;
    let u = 0,
      F = 0;
    for (let m = 0; m < M; m++) u += p[m] * y[m];
    for (let i = a; i < b; i++) F += xr[i];
    F = (F - q.gN[k] * u) / (1 + q.gN[k] * q.cs[k]);
    u += q.cs[k] * F;
    for (let i = a; i < b; i++) {
      const r = xr[i],
        s = xi[i] - kick[i] * u;
      xr[i] = r * cr[i] - s * ci[i];
      xi[i] = r * ci[i] + s * cr[i];
    }
    const { n, mix } = q.rest;
    for (let i = 0, o = k * n; i < n; i++) this.c[i] += mix[o + i] * F;
    F *= h;
    for (let m = 0; m < M; m++) f[m] += p[m] * F;
  }

  /** 打った直後の力を f へ足す */
  private strikes(): void {
    const { f, c, zr, zi, xr, xi } = this,
      { M, pu, steps } = this.q,
      { n, mix } = this.q.rest;
    for (const t of this.hits) {
      const { e, key, sub, si, sx } = t.h,
        j = t.j++,
        k = key - KEY_LO,
        a = e[3 * j],
        b = e[3 * j + 1],
        u = e[3 * j + 2],
        pb = this.q.pb[k],
        pe = this.q.pe[k];
      for (let m = 0; m < M; m++) f[m] += a * pb[m] + b * pe[m] + u * pu[m];
      for (let i = 0, o = k * n; i < n; i++) c[i] += (mix[o + i] * a) / this.h;
      const i = j - (steps - this.fade);
      if (i < 0 || i >= this.fade) continue;
      for (let m = 0, s = 2 * M * i; m < M; m++) {
        zr[m] -= sub[s + 2 * m];
        zi[m] -= sub[s + 2 * m + 1];
      }
      for (let p = 0, s = 2 * si.length * i; p < si.length; p++, s += 2) {
        xr[si[p]] -= sx[s];
        xi[si[p]] -= sx[s + 1];
      }
    }
    while (this.hits.length && this.hits[0].j >= steps) this.hits.shift();
  }

  /** n 回進め、左右の音圧を L・R の o から足す */
  run(L: Float64Array, R: Float64Array, o: number, n: number): void {
    if (!this.awake) return;
    const { zr, zi, br, bi, y, f, hist, c } = this,
      { M, li, rest } = this.q,
      [r0, r1, r2, r3] = this.q.rl;
    if (this.dirty) this.setup();
    for (let t = 0; t < n; t++) {
      c.fill(0);
      for (let m = 0; m < M; m++) {
        y[m] = zi[m] / li[m];
        f[m] = 0;
      }
      for (let q = 0; q < this.non; q++) this.strings(this.on[q]);
      if (this.hits.length) this.strikes();
      let l = 0,
        r = 0,
        sl = 0,
        sr = 0;
      this.hp = (this.hp || rest.len) - 1;
      for (let q = 0; q < rest.n; q++) {
        const H = hist[q],
          a = 2 * q * rest.len,
          b = a + rest.len;
        H[this.hp] = H[this.hp + rest.len] = c[q];
        for (let i = 0; i < rest.len; i++) {
          const v = H[this.hp + i];
          sl += v * rest.fir[a + i];
          sr += v * rest.fir[b + i];
        }
      }
      for (let m = 0; m < M; m++) {
        const d = f[m],
          a = zr[m] + 0.5 * d,
          b = zi[m],
          a1 = a + 0.5 * d;
        l += r0[m] * a - r1[m] * b;
        r += r2[m] * a - r3[m] * b;
        zr[m] = a1 * br[m] - b * bi[m];
        zi[m] = a1 * bi[m] + b * br[m];
      }
      L[o + t] += 2 * l + sl;
      R[o + t] += 2 * r + sr;
    }
  }

  /** 小さくなった弦を外す。th は弦の力の大きさ [N] */
  prune(th: number): void {
    if (!this.awake || this.hits.length) return;
    for (let k = 0; k < KEYS; k++) {
      if (!this.live[k] || !this.damped[k]) continue;
      const a = this.q.base[k],
        b = this.q.base[k + 1];
      let e = 0;
      for (let i = a; i < b; i++) e = Math.max(e, Math.abs(this.xr[i]) + Math.abs(this.xi[i]));
      if (e >= th) continue;
      this.live[k] = 0;
      this.xr.fill(0, a, b);
      this.xi.fill(0, a, b);
      this.dirty = true;
    }
  }

  reset(): void {
    for (const a of [this.xr, this.xi, this.zr, this.zi, ...this.hist]) a.fill(0);
    this.live.fill(0);
    this.hits = [];
    this.awake = false;
    this.dirty = true;
  }
}
