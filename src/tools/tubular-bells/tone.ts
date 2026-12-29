/** 叩いた管の音: 部分音ごとの強さと余韻を求め、減っていく正弦波を足し合わせる */
import { RATE } from '@lib/audio/struck-sound';
import { at, NP, type Tube } from './tube';

export type HamId = 'soft' | 'std' | 'hard';
export interface Hammer {
  id: HamId;
  name: string;
  /** 管に触れている時間 [s] */
  tc: number;
  /** 音の大きさをそろえる倍率 */
  gain: number;
  /** 図の色（0〜1） */
  color: readonly [number, number, number];
}
export const HAMMERS: Record<HamId, Hammer> = {
  soft: { id: 'soft', name: 'やわらかい', tc: 0.0009, gain: 1.18, color: [0.42, 0.06, 0.07] },
  std: { id: 'std', name: '標準', tc: 0.00038, gain: 0.71, color: [0.62, 0.42, 0.24] },
  hard: { id: 'hard', name: '硬い', tc: 0.00017, gain: 0.56, color: [0.86, 0.84, 0.78] },
};

export interface Partial {
  f: number;
  a: number;
  /** 60 dB 小さくなるまでの時間 [s] */
  t60: number;
}
/** 半周期の正弦波の力が、振動数 f の揺れを起こす強さ */
function push(f: number, tc: number): number {
  const x = 2 * f * tc,
    d = 1 - x * x;
  return Math.abs(d) < 1e-3 ? Math.PI / 4 : Math.abs(Math.cos((Math.PI * x) / 2) / d);
}
/** 細い管は低い音を外へ出しにくい。録音の強さに合わせた 0〜1 の割合 */
function radiate(f: number): number {
  const r = (f / 600) ** 4.5;
  return r / (1 + r);
}
/** 1 秒あたりの減り方。空気へ出る分・金属の中で失う分に、吊すひもへ逃げる分を足す。録音の余韻に合わせた */
function loss(f: number, hang: number): number {
  const x = f / 1000;
  return 0.015 + (0.062 * x ** 2.55) / (1 + (x / 6) ** 2) + 0.6 * hang * hang;
}
/** 吊す位置（上端からの割合） */
export const HANG = 0.045;
/** 管 t の、上端から割合 s の位置を叩いた音 */
export function strike(t: Tube, { tc }: Hammer, s = 0, hang = HANG): Partial[] {
  return t.modes.map(({ f, w }) => ({
    f,
    a: ((at(w, s) * Math.sqrt(t.M)) / 2) * radiate(f) * push(f, tc),
    t60: 1 / loss(f, at(w, hang) / w[NP - 1]),
  }));
}
/** 叩いてから age 秒後の大きさ [dB]。age が負なら鳴っていない */
export const level = (p: Partial, age: number): number =>
  age < 0 ? -200 : 20 * Math.log10(Math.abs(p.a) + 1e-6) - (60 * age) / p.t60;

/** 波形の長さの上限 [s] */
const LONG = 9;
/** 最も強い部分音より 60 dB 小さくなるまでの長さ [s] */
function length(ps: readonly Partial[]): number {
  const top = Math.max(...ps.map((p) => Math.abs(p.a)), 1e-6),
    each = ps.map((p) => (p.t60 * (60 + 20 * Math.log10(Math.abs(p.a) / top + 1e-9))) / 60);
  return Math.min(LONG, Math.max(0.15, ...each));
}
/** 振動数 f で減っていく正弦波を足す。始めの on サンプルでは少しずつ大きくする */
function ring(o: Float32Array, f: number, a: number, t60: number, on: number): void {
  const w = (2 * Math.PI * f) / RATE,
    r = Math.exp(-Math.log(1000) / (t60 * RATE)),
    c = 2 * r * Math.cos(w),
    rr = r * r,
    n = Math.min(o.length, Math.ceil(t60 * 1.2 * RATE));
  let y1 = -Math.sin(w) / r,
    y2 = -Math.sin(2 * w) / rr;
  for (let i = 0; i < n; i++) {
    const y = c * y1 - rr * y2;
    y2 = y1;
    y1 = y;
    o[i] += a * y * (i < on ? 0.5 - 0.5 * Math.cos((Math.PI * i) / on) : 1);
  }
}
/** ハンマーの当たる短い雑音を足す */
function knock(o: Float32Array, tc: number, gain: number): void {
  const n = Math.min(o.length, Math.round(0.014 * RATE)),
    k = Math.min(0.8, 1 / (1 + tc * 5000));
  let low = 0,
    seed = 7;
  for (let i = 0; i < n; i++) {
    seed = (seed * 16807) % 2147483647;
    low += k * (seed / 1073741823.5 - 1 - low);
    o[i] += 0.16 * gain * low * Math.exp(-i / (0.0024 * RATE));
  }
}
/** 部分音の並び ps の波形 */
export function render(ps: readonly Partial[], { tc, gain }: Hammer): Float32Array<ArrayBuffer> {
  const o = new Float32Array(Math.ceil(length(ps) * RATE)),
    on = Math.max(5, Math.round(tc * RATE));
  ps.forEach(({ f, a, t60 }, k) => {
    if (Math.abs(a) < 1e-4 || f > 18000) return;
    /* 実物の管はわずかに丸くないので、揺れが近い 2 つの高さに分かれてゆっくりうなる */
    const near = f * (1 + 0.00022 + 0.00016 * Math.sin(k * 2.3 + f));
    ring(o, f, a * 0.84 * gain, t60, on);
    ring(o, near, a * 0.2 * gain, t60, on);
  });
  knock(o, tc, gain * Math.min(1, Math.max(...ps.map((p) => Math.abs(p.a)))));
  const cut = Math.min(o.length, Math.round(0.25 * RATE));
  for (let i = 0; i < cut; i++) o[o.length - 1 - i] *= i / cut;
  return o;
}

/** 聴き比べる音の長さ [s] と、倍音の強さ */
const TONE = { len: 1.3, harm: [1, 0.35, 0.16, 0.07] };
/** 高さ f の、整数倍の倍音だけの音 */
export function plain(f: number): Float32Array<ArrayBuffer> {
  const n = Math.round(TONE.len * RATE),
    edge = 0.03 * RATE;
  return Float32Array.from({ length: n }, (_, i) => {
    const s = TONE.harm.reduce((v, a, k) => v + a * Math.sin((2 * Math.PI * f * (k + 1) * i) / RATE), 0);
    return 0.16 * s * Math.min(1, i / edge, (n - i) / (8 * edge));
  });
}
