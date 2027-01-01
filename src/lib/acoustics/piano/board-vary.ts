/**
 * 響板の厚さと木材を標準から変えた表を作る（DOM に依存しない。1 回に数百 ms かかるので Worker で呼ぶ）。
 * 標準の響板のモードを組み合わせ直す方法で、低い側（TOP より下）のモードの周波数・形・音の出方を求め直す。
 * それより上は標準のモードのまま、大きさだけを周波数ごとの滑らかな補正で変える。標準の値では何も変えない。
 * 表（public/piano/<種類>-vary.bin）の作り方は design/pages/piano.md の「響板の表」
 */
import { fft, ifft, plan } from '@lib/dsp/fft';
import { BASE_FS, type BoardData, type Entry, LEAD_S, openTable, REST_FS, type WaveSet } from './board-data';
import { fitRest, sampled } from './board-rate';
import { eigen } from './eigen';
import { BOARD_TOP, STRING_TOP } from './low';
import { KEYS } from './strings';

const W2 = 2 * Math.PI;
/** 求め直したモードを使う上限と、その音を差し替える範囲の上の端 [Hz]（TOP_F から TOP_E までで標準へ戻す） */
const TOP = 1800,
  TOP_F = 2000,
  TOP_E = 2450;
/** 応答の差を求める窓の長さ [s] と、折り返しを抑えるための減衰 [1/s] */
const SPAN = 2048 / 24000,
  SIGMA = 80;
/** 残りのフィルタを合わせる範囲: 下の端と、弱めながら 0 にする範囲 [Hz] */
const REST_LO = 20,
  REST_MID = 1150,
  REST_HI = 1450;

interface Header {
  n: number;
  /** 行列の目盛りの大きさ */
  step: Record<'k1' | 'k2' | 'k3' | 'd0' | 'd1' | 'd2' | 'm1', number>;
  /** エゾマツの密度の増し分と、板のほかの部分のうち木材とともに変わる割合 */
  rho: [number, number];
  /** モードの速さ → 聴く位置の音圧の応答: 標本化周波数・時刻 0 の前の点数・長さ */
  rfs: number;
  rlead: number;
  rlen: number;
  /** 応答に足りない低い側を補う波形: 使う上限 [Hz]・標本化周波数・時刻 0 の前の点数・長さ */
  low: [top: number, fs: number, lead: number, len: number];
  /** 高い側の補正 [dB]: 周波数・厚さの倍率 − 1・[木材][厚さ][周波数]（p は音圧、y は駒の動きやすさ） */
  hi: { f: number[]; h: number[]; p: number[][][]; y: number[][][] };
  at: Entry[];
}
export type VaryTable = ReturnType<typeof openTable<Header>>;
/** 縮めてある表を戻す */
export const inflate = (buf: ArrayBuffer): Promise<ArrayBuffer> =>
  new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
export const parseVary = async (buf: ArrayBuffer): Promise<VaryTable> => openTable<Header>(await inflate(buf));

export interface Variation {
  /** 厚さの倍率（標準が 1） */
  h: number;
  fir: boolean;
}

/** 直線で補う（端の外は端の値） */
const lerp = (x: number, xs: readonly number[], ys: readonly number[]): number => {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++)
    if (x < xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
  return ys[ys.length - 1];
};
/** 節点を通る多項式（ラグランジュ） */
const through = (x: number, xs: readonly number[], ys: readonly number[]): number =>
  ys.reduce((s, y, i) => s + xs.reduce((p, q, j) => (j === i ? p : (p * (x - q)) / (xs[i] - q)), y), 0);

/** 表の式から、厚さと木材に合う剛性（標準のモードの角周波数で割った値）と質量の行列を作る */
function matrices({ H, raw }: VaryTable, { h, fir }: Variation): { K: Float64Array; M: Float64Array } {
  const n = H.n,
    x = h - 1,
    w = fir ? 1 : 0,
    [q, al] = H.rho,
    part = (name: keyof Header['step']) => raw(name).v,
    [k1, k2, k3, d0, d1, d2, m1] = (['k1', 'k2', 'k3', 'd0', 'd1', 'd2', 'm1'] as const).map(part),
    s = H.step,
    K = new Float64Array(n * n),
    M = new Float64Array(n * n);
  for (let i = 0, t = 0; i < n; i++)
    for (let j = 0; j <= i; j++, t++) {
      const one = i === j ? 1 : 0,
        m = m1[t] * s.m1;
      K[i * n + j] = K[j * n + i] =
        one +
        x * (k1[t] * s.k1 + x * (k2[t] * s.k2 + x * k3[t] * s.k3)) +
        w * (d0[t] * s.d0 + x * (d1[t] * s.d1 + x * d2[t] * s.d2));
      M[i * n + j] = M[j * n + i] = one + x * m + w * q * ((1 + x) * m + al * (one - m));
    }
  return { K, M };
}

/** モードの速さの応答 s/(s² + ηω s + ω²) の s = SIGMA + iw での値 */
const velocity = (f: number, eta: number, w: number): [number, number] => {
  const o = W2 * f,
    a = SIGMA * SIGMA - w * w + eta * o * SIGMA + o * o,
    b = 2 * SIGMA * w + eta * o * w,
    d = a * a + b * b;
  return [(SIGMA * a + w * b) / d, (w * a - SIGMA * b) / d];
};

/** 波形の組に、周波数ごとの大きさ gain を掛け、差のスペクトル add（鍵 → bin ごとの左右の実部・虚部）を足す */
function reshape(
  w: WaveSet,
  gain: (f: number) => number,
  add: readonly Float64Array[],
  bins: number,
  lp: (f: number) => number,
): WaveSet {
  const N = Math.round(SPAN * BASE_FS),
    /* 波形の標本化周波数のままで長さを 2 の累乗にそろえる。8 kHz の波形は 24 kHz で計算して 3 つに 1 つを取る */
    skip = w.fs === BASE_FS / 6 ? 3 : 1,
    fs = w.fs * skip,
    n = (N * fs) / BASE_FS,
    p = plan(n),
    { re, im } = p,
    rows = w.rows.map((row, k) => {
      const out = new Float32Array(row.length),
        D = add[k];
      /* 差の分 */
      re.fill(0);
      im.fill(0);
      for (let i = 1; i < bins; i++) {
        const f = i / SPAN,
          g = lp(f) / SPAN / BASE_FS,
          [a, b, c, d] = [D[4 * i], D[4 * i + 1], D[4 * i + 2], D[4 * i + 3]];
        /* 左を実部、右を虚部にまとめる。負の周波数は共役 */
        re[i] = g * n * (a - d);
        im[i] = g * n * (b + c);
        re[n - i] = g * n * (a + d);
        im[n - i] = g * n * (c - b);
      }
      ifft(p);
      for (let i = 0; i < w.len; i++) {
        const e = Math.exp((SIGMA * i) / w.fs);
        out[2 * i] = re[i * skip] * e;
        out[2 * i + 1] = im[i * skip] * e;
      }
      /* 標準の波形の、高い側の大きさ。位相は変えない */
      const m = 2 ** Math.ceil(Math.log2(w.len * 1.25)),
        q = plan(m);
      q.re.fill(0);
      q.im.fill(0);
      for (let i = 0; i < w.len; i++) {
        q.re[i] = row[2 * i];
        q.im[i] = row[2 * i + 1];
      }
      fft(q);
      for (let i = 0; i < m; i++) {
        const g = gain((Math.min(i, m - i) * w.fs) / m);
        q.re[i] *= g;
        q.im[i] *= g;
      }
      ifft(q);
      for (let i = 0; i < w.len; i++) {
        out[2 * i] += q.re[i];
        out[2 * i + 1] += q.im[i];
      }
      return out;
    });
  return { ...w, rows };
}

/** 標準の表 d と、変えるための表 t から、厚さと木材を変えた表を作る。標準の値なら d をそのまま返す */
export function varyBoard(d: BoardData, t: VaryTable, v: Variation): BoardData {
  if (v.h === 1 && !v.fir) return d;
  const { H } = t,
    n = H.n,
    f0 = t.raw('f').v,
    { K, M } = matrices(t, v);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) K[i * n + j] *= W2 * f0[i] * W2 * f0[j];
  const { val, vec } = eigen(K, M, n),
    f1 = val.map((x) => Math.sqrt(Math.max(0, x)) / W2);
  /* 使うモードの数: 求め直した側 A、標準の側 B（B から後ろは標準のまま） */
  let A = 0,
    B = 0;
  while (A < n && f1[A] < TOP) A++;
  while (B < n && d.f[B] < TOP) B++;
  const N = A + d.n - B,
    etaAt = (f: number) => lerp(f, Array.from(d.f), Array.from(d.eta)),
    [gb, fc, o] = d.lp,
    lp = (f: number) => 10 ** (gb / 20) / Math.sqrt(1 + (f / fc / 1000) ** (2 * o)),
    /** 標準のモードの値の並びを、求め直したモードの値にする */
    mix = (x: (m: number) => number): Float64Array => {
      const y = new Float64Array(A);
      for (let m = 0; m < n; m++) {
        const g = x(m);
        for (let i = 0; i < A; i++) y[i] += g * vec[m * n + i];
      }
      return y;
    },
    hiAt = (c: 'p' | 'y') => {
      const db = H.hi[c][v.fir ? 1 : 0],
        at = H.hi.f.map((_, j) =>
          through(
            v.h - 1,
            H.hi.h,
            db.map((r) => r[j]),
          ),
        ),
        lf = H.hi.f.map(Math.log2);
      return (f: number) => 10 ** (lerp(Math.log2(Math.max(f, 1)), lf, at) / 20);
    },
    gp = hiAt('p'),
    gy = hiAt('y');
  const eta = Float32Array.from({ length: N }, (_, i) => (i < A ? etaAt(f1[i]) : d.eta[i - A + B])),
    f = Float32Array.from({ length: N }, (_, i) => (i < A ? f1[i] : d.f[i - A + B])),
    /* 動きやすさは駒の値の 2 乗に比例するので、駒の値には平方根を掛ける */
    hy = Float64Array.from({ length: d.n }, (_, m) => (m < B ? 1 : Math.sqrt(gy(d.f[m])))),
    row = (x: ArrayLike<number>, edge: boolean): Float32Array => {
      const y = mix((m) => (edge ? x[m] / lp(d.f[m]) : x[m]));
      return Float32Array.from({ length: N }, (_, i) =>
        i < A ? y[i] * (edge ? lp(f1[i]) : 1) : x[i - A + B] * hy[i - A + B],
      );
    },
    pb = d.pb.map((x) => row(x, false)),
    pe = d.pe.map((x) => row(x, true)),
    pu = row(d.pu, false);

  /* モードの速さ → 音圧。標準のモードの応答 r を、極での値が表の値に合うように足して使う（r は TOP_F の少し上までしか持たない） */
  const r = t.rows('r'),
    rLow = t.rows('low'),
    { rfs, rlead, rlen } = H,
    [lowTop, lowFs, lowLead, lowLen] = H.low,
    respond = (sr: number, si: number, m: number, c: number): [number, number] => {
      /* 減衰する振動（sr < 0）では、遅れて届く音ほど大きく数えてしまう。表を作ったときと同じ長さで切る */
      const x = r[m],
        end = sr < 0 ? Math.min(0.075, 0.01 - 2 / sr) : Number.POSITIVE_INFINITY,
        o0 = c * rlen,
        g = Math.exp(-sr / rfs),
        cr = g * Math.cos(si / rfs),
        ci = -g * Math.sin(si / rfs);
      let a = 0,
        b = 0;
      /* ホーナー法 */
      for (let i = rlen - 1; i >= 0; i--) {
        const cut = Math.min(1, Math.max(0, 5 - (4 * (i - rlead)) / rfs / end)),
          z = a * cr - b * ci + cut * x[o0 + i];
        b = a * ci + b * cr;
        a = z;
      }
      const e = Math.exp((sr * rlead) / rfs),
        pr = e * Math.cos((si * rlead) / rfs),
        pi = e * Math.sin((si * rlead) / rfs);
      let x0 = a * pr - b * pi,
        y0 = a * pi + b * pr;
      const over = (si / W2 - lowTop) / (lowFs / 2 - lowTop);
      if (over < 1) {
        const q = rLow[m],
          fade = over > 0 ? 1 - over : 1;
        for (let i = 0; i < lowLen; i++) {
          const at = (i - lowLead) / lowFs,
            z = q[c * lowLen + i] * fade * Math.exp(-sr * at) * Math.min(1, Math.max(0, 5 - (4 * at) / end));
          x0 += z * Math.cos(si * at);
          y0 -= z * Math.sin(si * at);
        }
      }
      return [x0, y0];
    },
    fix = [0, 1].map((c) =>
      Array.from({ length: n }, (_, m) => {
        const w = W2 * d.f[m],
          [a, b] =
            d.f[m] > TOP_F
              ? [d.rad[2 * c][m], d.rad[2 * c + 1][m]]
              : respond((-d.eta[m] * w) / 2, w * Math.sqrt(1 - d.eta[m] ** 2 / 4), m, c);
        return [d.rad[2 * c][m] - a, d.rad[2 * c + 1][m] - b];
      }),
    ),
    rad = d.rad.map((x) => {
      const y = new Float32Array(N);
      for (let i = A; i < N; i++) y[i] = (x[i - A + B] * gp(f[i])) / hy[i - A + B];
      return y;
    });
  for (let i = 0; i < A; i++) {
    const w = W2 * f[i],
      sr = (-eta[i] * w) / 2,
      si = w * Math.sqrt(1 - eta[i] ** 2 / 4);
    for (let c = 0; c < 2; c++) {
      let a = 0,
        b = 0;
      for (let m = 0; m < n; m++) {
        const g = vec[m * n + i];
        if (Math.abs(g) < 1e-4) continue;
        const [x, y] = respond(sr, si, m, c);
        a += g * (x + fix[c][m][0]);
        b += g * (y + fix[c][m][1]);
      }
      rad[2 * c][i] = a;
      rad[2 * c + 1][i] = b;
    }
  }

  /* 応答の差のスペクトル（s = SIGMA + iw）: 求め直したモードの和 − 標準のモードの和 */
  const bins = Math.floor(TOP_E * SPAN) + 1,
    F = (k: number) => Array.from({ length: k }, () => new Float64Array(4 * bins)),
    db = F(KEYS),
    de = F(KEYS),
    du = F(1),
    one = new Float64Array(4 * n),
    cur = new Float64Array(4 * (A + B)),
    wOf = (i: number) => (W2 * i) / SPAN;
  /* 縁の力の低域通過は、最後に周波数ごとに掛ける */
  const pe0 = Array.from({ length: KEYS }, (_, k) => pe[k].slice(0, A).map((x, i) => x / lp(f[i]))),
    pe1 = Array.from({ length: KEYS }, (_, k) => d.pe[k].slice(0, B).map((x, m) => x / lp(d.f[m])));
  for (let i = 1; i < bins; i++) {
    const w = wOf(i),
      fr = i / SPAN,
      fade = fr < TOP_F ? 1 : Math.cos(((Math.PI / 2) * (fr - TOP_F)) / (TOP_E - TOP_F)) ** 2,
      g = gp(fr),
      lr = Math.exp(-SIGMA * LEAD_S) * Math.cos(w * LEAD_S) * fade,
      li = -Math.exp(-SIGMA * LEAD_S) * Math.sin(w * LEAD_S) * fade;
    for (let m = 0; m < n; m++)
      for (let c = 0; c < 2; c++) {
        const [a, b] = respond(SIGMA, w, m, c);
        one[4 * m + 2 * c] = a;
        one[4 * m + 2 * c + 1] = b;
      }
    cur.fill(0);
    for (let q = 0; q < A + B; q++) {
      const [yr, yi] = q < A ? velocity(f[q], eta[q], w) : velocity(d.f[q - A], d.eta[q - A], w);
      for (let c = 0; c < 2; c++) {
        let a = 0,
          b = 0;
        if (q < A)
          for (let m = 0; m < n; m++) {
            const u = vec[m * n + q];
            a += u * one[4 * m + 2 * c];
            b += u * one[4 * m + 2 * c + 1];
          }
        else {
          a = -g * one[4 * (q - A) + 2 * c];
          b = -g * one[4 * (q - A) + 2 * c + 1];
        }
        const x = a * yr - b * yi,
          y = a * yi + b * yr;
        cur[4 * q + 2 * c] = x * lr - y * li;
        cur[4 * q + 2 * c + 1] = x * li + y * lr;
      }
    }
    const put = (out: Float64Array, p: ArrayLike<number>, old: ArrayLike<number>): void => {
      for (let c = 0; c < 4; c++) {
        let s = 0;
        for (let q = 0; q < A; q++) s += p[q] * cur[4 * q + c];
        for (let q = 0; q < B; q++) s += old[q] * cur[4 * (A + q) + c];
        out[4 * i + c] = s;
      }
    };
    for (let k = 0; k < KEYS; k++) {
      put(db[k], pb[k], d.pb[k]);
      put(de[k], pe0[k], pe1[k]);
    }
    put(du[0], pu, d.pu);
  }

  /* 低い側の計算が受け持たない分のフィルタを、差の分だけ直す */
  const lo = Math.ceil(REST_LO * SPAN),
    nf = Math.floor(REST_HI * SPAN) - lo,
    C = 4 * nf,
    w = Float64Array.from({ length: nf }, (_, i) => wOf(lo + i)),
    D = new Float64Array(KEYS * C),
    { n: q, len, mix: mx, fir } = d.rest,
    want = new Float64Array(q * C),
    fadeAt = w.map((x) => Math.min(1, (REST_HI - x / W2) / (REST_HI - REST_MID)));
  for (let j = 0; j < q; j++)
    for (let c = 0; c < 2; c++)
      for (let i = 0; i < nf; i++)
        for (let l = 0; l < len; l++) {
          const g = fir[(2 * j + c) * len + l] * Math.exp((-SIGMA * l) / REST_FS),
            x = (w[i] * l) / REST_FS;
          want[j * C + 4 * i + 2 * c] += g * Math.cos(x);
          want[j * C + 4 * i + 2 * c + 1] -= g * Math.sin(x);
        }
  const sums = (B0: { f: Float32Array; eta: Float32Array; rad: Float32Array[] }): Float64Array[] => {
      const out: Float64Array[] = [];
      for (let m = 0; m < B0.f.length; m++) {
        const o1 = W2 * B0.f[m],
          lr = (-B0.eta[m] * o1) / 2,
          li = o1 * Math.sqrt(1 - B0.eta[m] ** 2 / 4);
        if (li >= W2 * BOARD_TOP) break;
        const y = new Float64Array(C),
          xi = -lr / (2 * li);
        for (let c = 0; c < 2; c++) {
          const a = B0.rad[2 * c][m],
            b = B0.rad[2 * c + 1][m];
          for (let i = 0; i < nf; i++)
            sampled(y, 4 * i + 2 * c, 1, w[i], lr, li, a / 2 - b * xi, a * xi + b / 2, 1 / REST_FS, SIGMA);
        }
        out.push(y);
      }
      return out;
    },
    olds = sums(d),
    news = sums({ f, eta, rad });
  for (let k = 0; k < KEYS; k++) {
    const R = D.subarray(k * C, (k + 1) * C);
    for (let i = 0; i < nf; i++) {
      /* db は波形の前倒し（LEAD_S）を含むので戻す */
      const e = Math.exp(SIGMA * LEAD_S),
        cr = e * Math.cos(w[i] * LEAD_S),
        ci = e * Math.sin(w[i] * LEAD_S);
      for (let c = 0; c < 4; c += 2) {
        const a = db[k][4 * (lo + i) + c],
          b = db[k][4 * (lo + i) + c + 1];
        R[4 * i + c] = a * cr - b * ci;
        R[4 * i + c + 1] = a * ci + b * cr;
      }
    }
    olds.forEach((y, m) => {
      const g = d.pb[k][m];
      for (let i = 0; i < C; i++) R[i] += g * y[i];
    });
    news.forEach((y, m) => {
      const g = pb[k][m];
      for (let i = 0; i < C; i++) R[i] -= g * y[i];
    });
    for (let i = 0; i < C; i++) R[i] *= fadeAt[i >> 2];
    for (let j = 0; j < q; j++) {
      const g = mx[k * q + j];
      for (let i = 0; i < C; i++) R[i] += g * want[j * C + i];
    }
  }
  /* 弦とやり取りする範囲（STRING_TOP まで）を優先して合わせる */
  const rest = fitRest(
    D,
    KEYS,
    w,
    q,
    len,
    REST_FS,
    SIGMA,
    w.map((x) => (x < W2 * STRING_TOP ? 1 : x < W2 * REST_MID ? 0.3 : 0.1)),
  );
  const flat = () => 1;
  return {
    ...d,
    n: N,
    f,
    eta,
    rad,
    pb,
    pe,
    pu,
    rest: { n: rest.n, len: rest.len, mix: Float32Array.from(rest.mix), fir: Float32Array.from(rest.fir) },
    h0: reshape(d.h0, gp, db, bins, flat),
    h1: reshape(d.h1, gp, de, bins, lp),
    h2: reshape(d.h2, gp, du, bins, flat),
    blend: { from: n, to: A, vec },
  };
}
