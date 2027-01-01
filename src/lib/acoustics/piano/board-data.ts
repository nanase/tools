/**
 * 響板の表の読み込み（DOM に依存しない）。表は 3 種類のピアノごとに 1 つ（public/piano/<種類>.bin）で、有限要素法で求めた
 * 響板のモード、鍵ごとの駒の値、空気の計算で求めた聴く位置への音の出方、打った直後の短い応答が入る。
 * 作り方は design/pages/piano.md の「響板の表」
 */
import { KEYS } from './strings';

/** 表に入っている値 1 つ分: 名前・形・型・始まりの位置 */
export type Entry = [name: string, shape: number[], type: 'f4' | 'i2' | 'i1', at: number];
interface Header {
  n: number;
  /** 値のある鍵の番号（あいだは 3 次スプラインで補う）。駒が 2 本に分かれる所は区間を分ける */
  keys: { pb: number[][]; pe: number[][]; h1: number[][] };
  /** 波形の大きさの目盛りの基準と、48 kHz から間引いた割合 */
  exp: { h0: number; h1: number; h2: number };
  dec: { h0: number; h1: number; h2: number };
  lead: number;
  tb: number;
  a: number;
  t0: number;
  lp: [number, number, number];
  bal: { k: number[]; f: number[]; t: number[][] };
  send: { f: number[]; db: number[] };
  at: Entry[];
}

/** 一定の間隔の、左右の波形の組（鍵 × 時間 × 左右） */
export interface WaveSet {
  /** 標本化周波数 [Hz] */
  fs: number;
  len: number;
  rows: Float32Array[];
}

/** 響板 1 枚の値。サンプリング周波数にはよらない */
export interface BoardData {
  /** モードの数・周波数 [Hz]・損失係数 */
  n: number;
  f: Float32Array;
  eta: Float32Array;
  /** モードの速さ → 聴く位置の音圧（左の実部・虚部、右の実部・虚部） */
  rad: Float32Array[];
  /** 鍵ごとの駒・手前の縁のモードの値と、全体が揺れるときのモードの値 */
  pb: Float32Array[];
  pe: Float32Array[];
  pu: Float32Array;
  /** 高いモードが低い周波数で出す分: 鍵ごとの混ぜ方と、REST_FS [Hz] の左右の FIR */
  rest: { n: number; len: number; mix: Float32Array; fir: Float32Array };
  /** 打った直後の応答（駒・縁・全体）。時刻 0 の LEAD_S 秒前から始まる */
  h0: WaveSet;
  h1: WaveSet;
  h2: WaveSet;
  /** 鍵の底に当たった揺れの長さ [ms]、強さの指数、遅れ [s] */
  tb: number;
  a: number;
  t0: number;
  /** 縁へ伝わる力の低域通過: 大きさ [dB]・境目 [kHz]・次数 */
  lp: readonly [number, number, number];
  /** 駒の力に掛ける補正 [dB]（鍵 × 周波数） */
  bal: Header['bal'];
  /** 部屋の響きへ送る音に掛ける補正 [dB]（全方向の平均 ÷ 聴く位置） */
  send: Header['send'];
  /** 厚さと木材を変えたとき: 低い側のモード（to 個）を、標準のモード（from 個）の組み合わせで表す係数（from × 行の幅 from） */
  blend?: { from: number; to: number; vec: Float64Array };
}

/** 表の波形のもとの標本化周波数、FIR の標本化周波数 [Hz]、応答の波形が始まる時刻の前倒し [s] */
export const BASE_FS = 48000,
  REST_FS = 3000,
  LEAD_S = 128 / BASE_FS;
/** 波形の大きさをそろえる区切りの長さ */
const BLOCK = 64;

/**
 * 節点 xs の値から、0〜n − 1 の整数の点の値を求める 3 次スプライン（両端は not-a-knot）の重み。
 * 1 行が 1 つの点で、列は節点
 */
export function splineWeights(xs: readonly number[], lo: number, hi: number): Float64Array[] {
  const n = xs.length,
    h = xs.slice(1).map((x, i) => x - xs[i]),
    /* 2 階微分 M の連立 1 次方程式 A M = C y（C も行列で持ち、y の代わりに単位行列を入れて解く） */
    A = Array.from({ length: n }, () => new Float64Array(2 * n));
  A[0][0] = h[1];
  A[0][1] = -(h[0] + h[1]);
  A[0][2] = h[0];
  A[n - 1][n - 3] = h[n - 2];
  A[n - 1][n - 2] = -(h[n - 3] + h[n - 2]);
  A[n - 1][n - 1] = h[n - 3];
  for (let i = 1; i < n - 1; i++) {
    A[i][i - 1] = h[i - 1];
    A[i][i] = 2 * (h[i - 1] + h[i]);
    A[i][i + 1] = h[i];
    A[i][n + i - 1] = 6 / h[i - 1];
    A[i][n + i] = -6 / h[i - 1] - 6 / h[i];
    A[i][n + i + 1] = 6 / h[i];
  }
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < n; r++) {
      if (r === c || !A[r][c]) continue;
      const g = A[r][c] / A[c][c];
      for (let j = c; j < 2 * n; j++) A[r][j] -= g * A[c][j];
    }
  }
  const M = (i: number, j: number) => A[i][n + j] / A[i][i];
  return Array.from({ length: hi - lo + 1 }, (_, q) => {
    const x = lo + q;
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const u = (xs[i + 1] - x) / h[i],
      v = 1 - u,
      c = (h[i] * h[i]) / 6,
      w = new Float64Array(n);
    for (let j = 0; j < n; j++) w[j] = c * ((u ** 3 - u) * M(i, j) + (v ** 3 - v) * M(i + 1, j));
    w[i] += u;
    w[i + 1] += v;
    return w;
  });
}

/** 値のある鍵の行から、全部の鍵の行を作る */
function fillKeys(rows: readonly Float32Array[], segs: readonly number[][], len: number): Float32Array[] {
  const out: Float32Array[] = [];
  let at = 0;
  segs.forEach((xs) => {
    splineWeights(xs, xs[0], xs[xs.length - 1]).forEach((w) => {
      const o = new Float32Array(len);
      w.forEach((g, j) => {
        if (Math.abs(g) < 1e-12) return;
        const r = rows[at + j];
        for (let i = 0; i < r.length; i++) o[i] += g * r[i];
      });
      out.push(o);
    });
    at += xs.length;
  });
  return out;
}

/** 表の中の値を名前で取り出す。初めの 4 バイトは見出し（JSON）の長さ */
export function openTable<H extends { at: Entry[] }>(buf: ArrayBuffer) {
  const size = new DataView(buf).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))) as H,
    at = new Map(H.at.map((e) => [e[0], e])),
    raw = (name: string): { shape: number[]; v: Float32Array | Int16Array | Int8Array } => {
      const e = at.get(name);
      if (!e) throw new Error(`響板の表に ${name} がない`);
      const [, shape, type, o] = e,
        len = shape.reduce((a, b) => a * b, 1),
        p = 4 + size + o;
      return {
        shape,
        v:
          type === 'f4'
            ? new Float32Array(buf, p, len)
            : type === 'i2'
              ? new Int16Array(buf, p, len)
              : new Int8Array(buf, p, len),
      };
    },
    /** 行ごとの大きさを掛けて戻す */
    rows = (name: string): Float32Array[] => {
      const { shape, v } = raw(name),
        s = raw(`${name}.s`).v,
        [n, len] = shape;
      return Array.from({ length: n }, (_, r) =>
        Float32Array.from(v.subarray(r * len, (r + 1) * len), (x) => x * s[r]),
      );
    };
  return { H, raw, rows };
}

/** 表を読む。形が合わなければ例外を投げる */
export function parseBoard(buf: ArrayBuffer): BoardData {
  /* rad は周波数の 2 乗で割ってある（およそ 2 乗に比例して大きくなるので、そのまま丸めると低いモードが粗くなる） */
  const { H, raw, rows } = openTable<Header>(buf),
    /** モードごとの大きさで持つ「モード × 鍵」を、「鍵 × モード」にする */
    byKey = (name: string, segs: number[][]): Float32Array[] => {
      const r = rows(name),
        k = r[0].length;
      return fillKeys(
        Array.from({ length: k }, (_, j) => Float32Array.from(r, (x) => x[j])),
        segs,
        H.n,
      );
    },
    wave = (name: 'h0' | 'h1' | 'h2', segs?: number[][]): WaveSet => {
      const { shape, v } = raw(name),
        e = raw(`${name}.e`).v,
        [n, blocks] = shape,
        len = blocks * BLOCK,
        o = Array.from({ length: n }, (_, k) => {
          const y = new Float32Array(2 * len);
          for (let b = 0; b < blocks; b++)
            for (let c = 0; c < 2; c++) {
              const g = 2 ** ((e[2 * (k * blocks + b) + c] + H.exp[name]) / 4);
              for (let i = 0; i < BLOCK; i++)
                y[2 * (b * BLOCK + i) + c] = g * v[2 * ((k * blocks + b) * BLOCK + i) + c];
            }
          return y;
        });
      return { fs: BASE_FS / H.dec[name], len, rows: segs ? fillKeys(o, segs, 2 * len) : o };
    },
    join = (r: Float32Array[]): Float32Array => {
      const o = new Float32Array(r.length * r[0].length);
      r.forEach((x, i) => {
        o.set(x, i * x.length);
      });
      return o;
    },
    fir = rows('fir'),
    f = raw('f').v as Float32Array,
    pb = byKey('pb', H.keys.pb);
  if (pb.length !== KEYS) throw new Error('響板の表の鍵の数が合わない');
  return {
    n: H.n,
    f,
    eta: rows('eta')[0],
    rad: rows('rad').map((x) => x.map((v, m) => v * f[m] * f[m])),
    pb,
    pe: byKey('pe', H.keys.pe),
    pu: rows('pu')[0],
    rest: { n: fir.length, len: fir[0].length / 2, mix: join(rows('mix')), fir: join(fir) },
    h0: wave('h0'),
    h1: wave('h1', H.keys.h1),
    h2: wave('h2'),
    tb: H.tb,
    a: H.a,
    t0: H.t0,
    lp: H.lp,
    bal: H.bal,
    send: H.send,
  };
}
