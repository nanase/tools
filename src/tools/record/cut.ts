/**
 * 音を溝の形にする（カッティング）。長さは µm。
 * 溝は開き 90° の V 字で、内周側の壁に左、外周側の壁に右の音を刻む（45/45 方式）
 */
import { FS, speedAt, TURN } from './disc';
import { riaa } from './riaa';

/** 信号 1 に当たる、壁の動く速さ [µm/s]（1 kHz で 14 cm/s） */
export const VREF = 140000;
/** 音を刻んでいないときの溝の深さ [µm] */
export const DEPTH = 30;
/** 隣の溝とぶつからない、横の振れの上限 [µm] */
const SIDEWAYS = 38;
/** 深さの振れの上限。これを超えると、溝が浅くなって針が外れる */
export const DEEPEST = 0.7 * DEPTH;
/**
 * 壁の動く速さの上限 [µm/s]。片面の中ほど（半径 100 mm）で、溝の曲がりが進む向きに対して 45° になる速さ。
 * これより急な溝は、刻む刃の裏側が壁に当たって削れない
 */
const STEEPEST = speedAt(100);
/** 曲の初めと終わりの、音のない溝 [s] */
export const LEAD = 2;
/** 曲の大きさをそろえる実効値と、超えない山の高さ */
const RMS = 0.17,
  PEAK = 0.95;

/** 溝の形。L・R は壁の変位で、unit を掛けると µm になる。終わりは初めにつながる */
export interface Cut {
  L: Int16Array;
  R: Int16Array;
  unit: number;
  /** 溝に収めるために弱めた割合（1 で弱めていない） */
  amp: number;
  /** 変位の最大 [µm]。左右の壁と、左右が同じ音のときの深さの振れ・逆の音にしたときの深さの振れ */
  max: { l: number; r: number; diff: number; sum: number };
  /** 1 回転ごとの振れの大きさ（0〜1）。盤面の濃淡に使う */
  loud: Float32Array;
}

/** 音の信号を壁の変位にする。針は溝の動く速さを読むので、録音の補正を掛けてから積分する */
export function engrave(x: Float32Array): Float32Array {
  const n = x.length,
    d = new Float32Array(n),
    q = riaa(false),
    /* 12 Hz より低い動きは残さない */
    leak = 1 - (2 * Math.PI * 12) / FS;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0,
    s = 0;
  /* 2 周して、終わりを初めへつなぐ */
  for (let p = 0; p < 2; p++)
    for (let i = 0; i < n; i++) {
      const u = x[i],
        y = q[0] * u + q[1] * x1 + q[2] * x2 - q[3] * y1 - q[4] * y2;
      x2 = x1;
      x1 = u;
      y2 = y1;
      y1 = y;
      s = s * leak + (y * VREF) / FS;
      d[i] = s;
    }
  return d;
}

/** 1 回転ごとの振れの大きさを、いちばん小さい回転を 0、大きい回転を 1 として並べる */
function loudness(a: Float32Array): Float32Array {
  const m = Math.round(FS * TURN),
    w = new Float32Array(Math.max(1, Math.round(a.length / m)));
  let lo = Number.POSITIVE_INFINITY,
    hi = 0;
  for (let i = 0; i < w.length; i++) {
    let s = 0;
    for (let j = 0; j < m; j += 7) s += Math.abs(a[(i * m + j) % a.length]);
    w[i] = s;
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  return w.map((v) => (hi > lo ? (v - lo) / (hi - lo) : 0.5));
}

/** 変位を、溝に収まる大きさにして 16 ビットに詰める */
function pack(l: Float32Array, r: Float32Array): Cut {
  const max = { l: 0, r: 0, diff: 0, sum: 0 };
  let step = 1e-9;
  for (let i = 0; i < l.length; i++) {
    if (i) step = Math.max(step, Math.abs(l[i] - l[i - 1]), Math.abs(r[i] - r[i - 1]));
    max.l = Math.max(max.l, Math.abs(l[i]));
    max.r = Math.max(max.r, Math.abs(r[i]));
    max.sum = Math.max(max.sum, Math.abs(l[i] + r[i]) * Math.SQRT1_2);
    max.diff = Math.max(max.diff, Math.abs(l[i] - r[i]) * Math.SQRT1_2);
  }
  const amp = Math.min(
      1,
      SIDEWAYS / Math.max(max.sum, 1e-6),
      DEEPEST / Math.max(max.diff, 1e-6),
      STEEPEST / (step * FS),
    ),
    unit = Math.max(1e-6, (amp * Math.max(max.l, max.r)) / 32767),
    k = amp / unit,
    int = (a: Float32Array) => {
      const o = new Int16Array(a.length);
      for (let i = 0; i < a.length; i++) o[i] = Math.round(a[i] * k);
      return o;
    };
  for (const m of ['l', 'r', 'diff', 'sum'] as const) max[m] *= amp;
  return { L: int(l), R: int(r), unit, amp, max, loud: loudness(l) };
}

/** 高さ f [Hz] の音を 1 回転ぶん刻む。高い音は、溝の曲がりがきつくなるので小さくする */
export function cutTone(f: number): Cut {
  const a = 0.55 * 10 ** (-0.2 * Math.max(0, Math.log2(f / 1000))),
    d = engrave(Float32Array.from({ length: FS * TURN }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / FS)));
  return pack(d, d);
}

/** 曲を刻む。実際のカッティングと同じように、低い音は左右をまとめ、大きさをそろえる */
export function cutSong(L: Float32Array, R: Float32Array): Cut {
  const n = L.length,
    p = Math.round(LEAD * FS),
    a = new Float32Array(n + 2 * p),
    b = new Float32Array(n + 2 * p),
    pole = (f: number) => Math.exp((-2 * Math.PI * f) / FS),
    c0 = pole(20),
    c1 = pole(150);
  let peak = 1e-6,
    sq = 0,
    m1 = 0,
    mid = 0,
    s1 = 0,
    side1 = 0,
    s3 = 0,
    side = 0;
  for (let i = 0; i < n; i++) {
    const m = (L[i] + R[i]) / 2,
      s = (L[i] - R[i]) / 2;
    mid = c0 * (mid + m - m1);
    m1 = m;
    /* 左右の差から 150 Hz より低い音を除き、深さの振れを抑える */
    side1 = c1 * (side1 + s - s1);
    s1 = s;
    side = c1 * (side + side1 - s3);
    s3 = side1;
    const x = mid + side,
      y = mid - side;
    a[p + i] = x;
    b[p + i] = y;
    peak = Math.max(peak, Math.abs(x), Math.abs(y));
    sq += x * x + y * y;
  }
  const g = Math.min(PEAK / peak, RMS / Math.max(1e-6, Math.sqrt(sq / (2 * Math.max(1, n)))));
  for (let i = p; i < p + n; i++) {
    const k = g * Math.min(1, (i - p) / 400, (p + n - i) / 400);
    a[i] *= k;
    b[i] *= k;
  }
  return pack(engrave(a), engrave(b));
}
