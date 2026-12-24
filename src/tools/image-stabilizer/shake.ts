/**
 * 手の揺れと補正の計算（DOM に依存しない）。揺れは縦と横の回転だけを扱う。
 * 揺れは周波数の違う正弦波の和で作り、大きさを測定値の平均の角速度に合わせる。値の出どころは SOURCES.md にある
 */
import { mulberry32 } from '@lib/num/rng';

/** 横と縦の組 */
export type Axis2 = readonly [x: number, y: number];
/** 補正の方式（動かす部品） */
export type Method = 'lens' | 'sensor';
/** hand: 手持ち、big: 大きな揺れ、fast: 細かく速い振動 */
export type Case = 'hand' | 'big' | 'fast';

const D2R = Math.PI / 180;

/* ---------- 揺れ ---------- */
/** 手持ちの角速度の平均 [°/s]。縦と横を合わせた大きさ */
export const MEAN_RATE = 2.18;
/** 大きな揺れの倍率と、細かい振動の周波数・振幅 */
export const BIG = 6;
export const FAST_HZ = 30;
const FAST_DEG = 0.035;
/** 角速度の周波数ごとの大きさ [Hz, 大きさ]。1 Hz 前後と 8〜11 Hz に山がある。大きさは形だけで、後で MEAN_RATE に合わせる */
const SPECTRUM: readonly Axis2[] = [
  [0, 0.04],
  [0.5, 0.2],
  [1, 0.2],
  [2, 0.14],
  [4, 0.09],
  [6, 0.1],
  [8, 0.14],
  [10, 0.15],
  [12, 0.11],
  [15, 0.09],
  [18, 0.06],
  [22, 0.04],
  [30, 0.015],
];
const TOP_HZ = 28;
/** 正弦波を置く間隔 [Hz] */
const DF = 0.23;

function magnitude(f: number): number {
  const i = SPECTRUM.findIndex(([g]) => g >= f);
  if (i <= 0) return i ? 0 : SPECTRUM[0][1];
  const [a, b] = [SPECTRUM[i - 1], SPECTRUM[i]];
  return a[1] + ((b[1] - a[1]) * (f - a[0])) / (b[0] - a[0]);
}
/** 種から決まる 0〜1 の乱数。近い番号の種でも並びが似ないように散らす */
export const seeded = (seed: number): (() => number) => mulberry32(seed * 2654435761);

/** 角速度の正弦波: 角周波数 [rad/s]・振幅 [°/s]・位相 */
interface Wave {
  w: number;
  a: number;
  p: number;
}
function waves(rnd: () => number, kind: Case): Wave[] {
  const list: Wave[] = [];
  let power = 0;
  for (let f = 0.15; f < TOP_HZ; f += DF) {
    const g = f + (rnd() - 0.5) * DF,
      m = magnitude(g);
    power += m ** 2 / 2;
    list.push({ w: 2 * Math.PI * g, a: m * Math.sqrt(-Math.log(1 - rnd() * 0.999)), p: rnd() * 2 * Math.PI });
  }
  /* 2 軸の角速度が独立な正規分布なら、大きさの平均は σ√(π/2) になる */
  const sigma = (MEAN_RATE / Math.sqrt(Math.PI / 2)) * (kind === 'big' ? BIG : 1);
  for (const v of list) v.a *= sigma / Math.sqrt(power);
  if (kind === 'fast') {
    const w = 2 * Math.PI * FAST_HZ;
    list.push({ w, a: w * FAST_DEG, p: rnd() * 2 * Math.PI });
  }
  return list;
}
/** 時刻 t0 から h ごとに [向き, 角速度] を出す。三角関数は初めだけ計算し、あとは回転で進める */
function track(list: readonly Wave[], t0: number, h: number): () => Axis2 {
  const on = (f: (v: Wave) => number): Float64Array => Float64Array.from(list, f),
    c = on((v) => Math.cos(v.w * t0 + v.p)),
    s = on((v) => Math.sin(v.w * t0 + v.p)),
    kc = on((v) => Math.cos(v.w * h)),
    ks = on((v) => Math.sin(v.w * h));
  return () => {
    let angle = 0,
      rate = 0;
    for (let i = 0; i < list.length; i++) {
      const { a, w } = list[i],
        next = c[i] * kc[i] - s[i] * ks[i];
      rate += a * c[i];
      angle += (a / w) * s[i];
      s[i] = s[i] * kc[i] + c[i] * ks[i];
      c[i] = next;
    }
    return [angle, rate];
  };
}

/* ---------- 補正 ---------- */
/** レンズを動かす方式で打ち消せる角度 [°] と、センサーを動かせる距離 [mm] */
export const LIMIT_DEG = 1;
export const LIMIT_MM = 1.5;
/** 部品が目標を追う速さ [Hz] と減衰、ゆっくりした動きを捨てる境目 [Hz] */
export const BAND_HZ = 75;
const DAMP = 0.7;
const LEAK_HZ = 0.04;
/** 打ち消せる角度の限り [°]。センサーを動かす方式では、焦点距離が長いほど小さい */
export const limitDeg = (m: Method, f: number): number => (m === 'lens' ? LIMIT_DEG : Math.atan(LIMIT_MM / f) / D2R);

/** 目標の向きへ部品を動かす 2 次遅れの追いかけ。1 軸分 */
export class Chaser {
  at = 0;
  private v = 0;
  step(to: number, h: number): number {
    const w = 2 * Math.PI * BAND_HZ;
    this.v += h * (w * w * (to - this.at) - 2 * DAMP * w * this.v);
    this.at += h * this.v;
    return this.at;
  }
}

/* ---------- 記録 ---------- */
/** 記録の刻み [s] */
const DT = 0.0005;
/** 露光の始まりの前と、いちばん長い露光の後に残す時間 [s] */
const SPARE = 0.4;
/** 露光の長さの上限 [s] */
const LONGEST = 1;
/** 補正をなじませる時間 [s] と、その間の刻み */
const WARM = 4,
  WARM_DT = DT * 4;
export interface Run {
  /** 記録の始まりの時刻 [s] と、点の数 */
  t0: number;
  n: number;
  /** カメラの向きと補正の量 [°]。横と縦を交互に並べる。向きは露光の始まりを 0 とする */
  cam: Float32Array;
  fix: Float32Array;
  /** 補正の限り [°] */
  limit: number;
}
export interface Shot {
  /** 揺れの番号。同じなら同じ揺れになる */
  shot: number;
  f: number;
  method: Method;
  kind: Case;
}
const kept = new Map<string, Run>();
const KEEP = 60;
/** 露光の始まりを時刻 0 とした記録を作る */
export function simulate(o: Shot): Run {
  const limit = limitDeg(o.method, o.f),
    key = [o.shot, o.kind, limit].join(),
    old = kept.get(key);
  if (old) return old;
  const rnd = seeded(o.shot + 11),
    xs = waves(rnd, o.kind),
    ys = waves(rnd, o.kind),
    from = 20 + rnd() * 40 - SPARE,
    n = Math.ceil((LONGEST + 2 * SPARE) / DT) + 1,
    cam = new Float32Array(n * 2),
    fix = new Float32Array(n * 2),
    /** ジャイロセンサーの角速度を足した向き */
    felt = [0, 0],
    part = [new Chaser(), new Chaser()];
  const step = (rate: Axis2, h: number): void => {
    for (const i of [0, 1]) felt[i] += h * (rate[i] - 2 * Math.PI * LEAK_HZ * felt[i]);
    const over = Math.hypot(...felt),
      k = over > limit ? limit / over : 1;
    for (const i of [0, 1]) part[i].step(felt[i] * k, h);
  };
  const warm = Math.round(WARM / WARM_DT),
    [xw, yw] = [xs, ys].map((l) => track(l, from - warm * WARM_DT, WARM_DT));
  for (let i = 0; i < warm; i++) step([xw()[1], yw()[1]], WARM_DT);
  const [x, y] = [xs, ys].map((l) => track(l, from, DT));
  for (let i = 0; i < n; i++) {
    const [p, q] = [x(), y()];
    step([p[1], q[1]], DT);
    cam.set([p[0], q[0]], i * 2);
    fix.set([part[0].at, part[1].at], i * 2);
  }
  const zero = Math.round(SPARE / DT) * 2,
    [zx, zy] = [cam[zero], cam[zero + 1]];
  for (let i = 0; i < n; i++) {
    cam[i * 2] -= zx;
    cam[i * 2 + 1] -= zy;
  }
  const run = { t0: -SPARE, n, cam, fix, limit };
  if (kept.size >= KEEP) kept.clear();
  kept.set(key, run);
  return run;
}
/** 時刻 t の値 [°] */
export function sample(r: Run, a: Float32Array, t: number): Axis2 {
  const q = Math.max(0, Math.min(r.n - 1.001, (t - r.t0) / DT)),
    i = Math.floor(q),
    k = q - i;
  return [a[i * 2] * (1 - k) + a[i * 2 + 2] * k, a[i * 2 + 1] * (1 - k) + a[i * 2 + 3] * k];
}
/** 補正の部品が、可動範囲の端に当たっているか */
export const stuck = (r: Run, t: number): boolean => Math.hypot(...sample(r, r.fix, t)) > r.limit * 0.985;

/* ---------- 像の動き ---------- */
/** 像のずれ [mm]。カメラの向きが角度 deg 変わると、遠くの物の像は f tan θ 動く */
export const shiftMm = (f: number, deg: number): number => f * Math.tan(deg * D2R);
/** 露光の始まりから見た像の位置 [mm]。on なら補正の後 */
export function image(r: Run, f: number, t: number, on: boolean): Axis2 {
  const c = sample(r, r.cam, t);
  if (!on) return [shiftMm(f, c[0]), shiftMm(f, c[1])];
  const p = sample(r, r.fix, t),
    q = sample(r, r.fix, 0);
  return [shiftMm(f, c[0] - p[0] + q[0]), shiftMm(f, c[1] - p[1] + q[1])];
}
/** 露光の間に像が動いた跡の、端から端までの長さ [µm] */
export function blurUm(r: Run, f: number, te: number, on: boolean): number {
  /* 細かい振動の山を逃さないように、1 ミリ秒ごとには見る */
  const n = Math.max(60, Math.ceil(te * 1000)),
    p = Array.from({ length: n + 1 }, (_, i) => image(r, f, (te * i) / n, on));
  let far = 0;
  for (const a of p) for (const b of p) far = Math.max(far, Math.hypot(a[0] - b[0], a[1] - b[1]));
  return far * 1000;
}
/** 目立ち始めるぶれの長さ [µm]。35 mm 判で点とみなす円の直径 */
export const VISIBLE_UM = 30;
/** 1 画素の大きさ [µm]。横 36 mm に 6,000 画素 */
export const PIXEL_UM = 6;
/** 写る範囲の横と縦 [mm] */
export const FRAME: Axis2 = [36, 24];
