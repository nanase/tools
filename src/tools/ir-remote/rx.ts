/** 受光部: 届いた光から 38 kHz の点滅だけを取り出し、強さが基準を超えた区間を読んで番号に戻す */
import { Xorshift128 } from '@lib/num/rng';
import { F0, type Fmt, LEAD, num, parity, type Span, UNIT } from './code';

/** 38 kHz の 1 周期を何点で表すか */
const PER = 8;
/** サンプリング周波数 [Hz] */
export const FS = F0 * PER;
export const us = (i: number): number => (i / FS) * 1e6;
export const at = (t: number): number => Math.round((t / 1e6) * FS);
/** 光を出す時間の割合（1/3） */
const DUTY = 1 / 3;
/** 1/3 の点滅に含まれる 38 kHz の成分の振幅（点滅の高さを 1 とする） */
const FUND = (2 / Math.PI) * Math.sin(Math.PI * DUTY);

export interface Src {
  on: readonly Span[];
  /** 強さ [mW/m²] */
  e: number;
  /** 送り始める時刻 [µs] */
  at?: number;
  /** 点滅のずれ（サンプルの数） */
  ph?: number;
}
export interface Air {
  /** 受光部に当たる変わらない光 [W/m²] */
  dc: number;
  /** ちらつく照明の強さ [mW/m²] */
  lamp: number;
}
export interface Rx {
  n: number;
  /** 届いた光・38 kHz の成分・その強さ・強さの基準・光ありの判定 */
  opt: Float32Array;
  bp: Float32Array;
  lv: Float32Array;
  th: Float32Array;
  out: Uint8Array;
  /** 読み取れる最小の強さ [mW/m²] */
  emin: number;
}

/** 明るい所での感度の落ち方 [明るさ W/m², 最小の強さ mW/m²]。TSOP382 のデータシートの図 6 の読み取り */
const SENS: readonly (readonly [number, number])[] = [
  [0.01, 0.1],
  [0.1, 0.18],
  [0.3, 0.26],
  [1, 0.42],
  [3, 0.65],
  [10, 1.35],
  [30, 1.95],
  [50, 2.2],
  [80, 2.85],
  [100, 3],
];
/** 図は代表値なので、1.5 倍して個体差の大きいほう（室内で仕様の最大値 0.25 mW/m² の近く）に合わせる */
const MARGIN = 1.5;
export function minE(dc: number): number {
  const i = SENS.findIndex(([a]) => dc <= a);
  if (i === 0) return SENS[0][1] * MARGIN;
  if (i < 0) return SENS[SENS.length - 1][1] * MARGIN;
  const [a, p] = SENS[i - 1];
  const [b, q] = SENS[i];
  return (p + ((q - p) * Math.log(dc / a)) / Math.log(b / a)) * MARGIN;
}

/** 照明のちらつきの速さ [Hz] と、明るさが増減する速さ [Hz] */
const LAMP = { f: 39500, slow: 100 } as const;
/** 照明の明るさ。時刻 t は秒 */
export const lampAt = (t: number): number => Math.max(0, Math.sin(2 * Math.PI * LAMP.slow * t + 0.6)) ** 2;

/** 届いた光 [mW/m²] */
function light(srcs: readonly Src[], air: Air, n: number, emin: number): Float32Array {
  const opt = new Float32Array(n);
  for (const { on, e, at: t0 = 0, ph = 0 } of srcs)
    for (const [a, b] of on) {
      const i0 = at(a + t0);
      const i1 = Math.min(n, at(b + t0));
      for (let i = i0; i < i1; i++) if ((i - i0 + ph) % PER < PER * DUTY) opt[i] += e;
    }
  /* 回路の雑音。明るい所ほど大きい */
  const r = new Xorshift128(7);
  for (let i = 0; i < n; i++) opt[i] += r.gauss() * emin * 0.48;
  if (air.lamp)
    for (let i = 0; i < n; i++) {
      const t = i / FS;
      opt[i] += air.lamp * lampAt(t) * (0.5 + 0.5 * Math.sin(2 * Math.PI * LAMP.f * t));
    }
  return opt;
}

/** srcs の光を len [µs] だけ受ける */
export function receive(srcs: readonly Src[], air: Air, len: number): Rx {
  const n = at(len);
  const emin = minE(air.dc);
  const opt = light(srcs, air, n, emin);
  const bp = new Float32Array(n);
  const lv = new Float32Array(n);
  const th = new Float32Array(n);
  const out = new Uint8Array(n);
  /* 38 kHz を中心にした帯域通過フィルタ（Q = 10。データシートの幅 f0/10） */
  const w0 = (2 * Math.PI * F0) / FS;
  const al = Math.sin(w0) / 20;
  const b = al / (1 + al);
  const c1 = (-2 * Math.cos(w0)) / (1 + al);
  const c2 = (1 - al) / (1 + al);
  const fall = Math.exp(-1 / (FS * 0.05));
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  let e = 0;
  let peak = 0;
  let hi = false;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const x = opt[i];
    const y = b * (x - x2) - c1 * y1 - c2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    bp[i] = y / FUND;
    /* 1/4 周期前の値と組にすると、波の高さになる */
    e += (Math.hypot(bp[i], i > 1 ? bp[i - 2] : 0) - e) * 0.06;
    lv[i] = e;
    /* 強い光が続くと基準も上がる */
    peak = Math.max(peak * fall, e);
    const t = Math.max(emin * 0.8, peak * 0.42);
    th[i] = t;
    hi = e > t * (hi ? 0.9 : 1.1);
    /* 数周期続いてから判定を変える */
    const cur = i ? out[i - 1] : 0;
    run = Number(hi) === cur ? 0 : run + 1;
    out[i] = run >= 24 ? Number(hi) : cur;
    if (run >= 24) run = 0;
  }
  return { n, opt, bp, lv, th, out, emin };
}

/** 読み取りの終わり方。none 点滅が見えない・len 長さが合わない・check 確認の値が合わない・other 別の機器・ok 読めた */
export type End = 'none' | 'len' | 'check' | 'other' | 'ok';
export interface Read {
  /** 読めたビットと、読めた時刻 */
  bits: { v: number; t: number }[];
  end: End;
  /** 終わった時刻 */
  t: number;
  /** ボタンの番号。読めなければ −1 */
  n: number;
  /** 長さが合わなかったビットの位置。なければ −1 */
  bad: number;
}

/** 光が出ていた区間 [µs] */
export function pulses(out: Uint8Array): Span[] {
  const list: Span[] = [];
  let s = -1;
  for (let i = 0; i <= out.length; i++) {
    const on = i < out.length && out[i] === 1;
    if (on && s < 0) s = i;
    if (!on && s >= 0) {
      list.push([us(s), us(i)]);
      s = -1;
    }
  }
  return list;
}

/** 光ありの判定から番号を読む。dev は自分の機器の番号 */
export function decode(fmt: Fmt, dev: number, out: Uint8Array): Read {
  const T = UNIT[fmt];
  const [a, b] = LEAD[fmt];
  const want = fmt === 'nec' ? 32 : 48;
  const P = pulses(out);
  const r: Read = { bits: [], end: 'none', t: P[0]?.[0] ?? 0, n: -1, bad: -1 };
  const near = (v: number, k: number, tol: number): boolean => Math.abs(v - k * T) <= tol * T;
  /* 始まりの合図を探す */
  let k = P.findIndex(([s, e], i) => i < P.length - 1 && near(e - s, a, a * 0.25) && near(P[i + 1][0] - e, b, b * 0.3));
  if (k < 0) {
    if (P.length > 2) {
      r.end = 'len';
      r.t = P[2][1];
    }
    return r;
  }
  const broken = (): Read => {
    r.end = 'len';
    r.bad = r.bits.length;
    return r;
  };
  r.t = P[k + 1][0];
  for (k++; r.bits.length < want; k++) {
    if (k + 1 >= P.length) return broken();
    const [s, e] = P[k];
    const next = P[k + 1][0];
    r.t = next;
    const v = near(next - s, 2, 0.75) ? 0 : near(next - s, 4, 0.95) ? 1 : -1;
    if (v < 0 || e - s > 2.1 * T || e - s < 0.35 * T) return broken();
    r.bits.push({ v, t: next });
  }
  r.t = P[k][1];
  const B = r.bits.map((x) => x.v);
  const g = (i: number, n: number): number => num(B.slice(i, i + n));
  const nec = fmt === 'nec';
  r.n = nec ? g(16, 8) : g(24, 8);
  const good = nec
    ? (g(0, 8) ^ g(8, 8)) === 255 && (r.n ^ g(24, 8)) === 255
    : parity(g(0, 16)) === g(16, 4) && (g(16, 8) ^ r.n ^ g(32, 8)) === g(40, 8);
  const mine = nec ? g(0, 8) === dev : g(0, 16) === dev;
  r.end = !good ? 'check' : mine ? 'ok' : 'other';
  return r;
}
