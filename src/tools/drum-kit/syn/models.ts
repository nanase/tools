/** 楽器の寸法と、録音の音に合わせて決めた値（params.json）から、太鼓とシンバルの計算に渡す値を作る */
import { type Clamp, type Cymbal, KNOTS, type Tap } from './cymbal';
import type { Drum, Hit, Mallet } from './drum';
import params from './params.json';

/** 音の計算の種類。snareoff は響き線を外したスネアドラム、hatopen は 2 枚が離れたハイハット */
export type ModelId = 'kick' | 'snare' | 'snareoff' | 'htom' | 'ltom' | 'hat' | 'hatopen' | 'pedal' | 'crash' | 'ride';
export interface Fit {
  p: Record<string, number>;
  /** 音色の補正の節の値 [dB] と、音量をそろえる倍率。gain2 は直径を変えて使うときに掛ける */
  eq: number[];
  gain: number;
  gain2?: number;
}
export const FITS: Record<ModelId, Fit> = params;

/** 叩き方と、楽器の変え方 */
export interface Blow {
  at: number;
  v: number;
  seed: number;
  /** ハイハットの触れ合い方の番号 */
  grip?: number;
  /** 直径と高さの倍率 */
  size: number;
  ten: number;
  /** 余韻の長さと、響き線の強さの倍率 */
  dur: number;
  wire: number;
  /** 波形の長さ [s]。無ければ余韻に合わせる */
  len?: number;
}

/** 録音の楽器の半径・深さ [m]・モードの上限 [Hz]・波形の長さ [s] */
const DRUMS = {
  snare: { a: 0.171, depth: 0.14, fmax: 6000, len: 0.55 },
  snareoff: { a: 0.171, depth: 0.14, fmax: 6000, len: 0.6 },
  htom: { a: 0.146, depth: 0.2, fmax: 4500, len: 1 },
  ltom: { a: 0.172, depth: 0.33, fmax: 4000, len: 1.1 },
  kick: { a: 0.222, depth: 0.34, fmax: 3000, len: 0.7 },
};
/** シンバルの半径 [m] と、ハイハットの 2 枚目の高さの倍率 */
const PLATES = {
  crash: { a: 0.203 },
  ride: { a: 0.254 },
  hat: { a: 0.178, twin: 1.043 },
  hatopen: { a: 0.178, twin: 1.043 },
  pedal: { a: 0.178, twin: 1.043 },
};
export type DrumId = keyof typeof DRUMS;
export type PlateId = keyof typeof PLATES;
export const isDrum = (id: ModelId): id is DrumId => id in DRUMS;

/** 太鼓の計算に渡す値 */
export function drumOf(id: DrumId, h: Blow): [Drum, Mallet, Hit] {
  const { p } = FITS[id],
    { len, ...base } = DRUMS[id],
    u = 1 / h.dur;
  const drum: Drum = {
    a: base.a * h.size,
    depth: base.depth * (h.size > 1 ? h.size : h.size < 1 ? 0.9 : 1),
    fmax: base.fmax,
    bat: { sigma: p.sb, c: p.cb * h.ten, a0: p.a0 * u, a1: p.a1 * u },
    res: { sigma: p.sr, c: p.cr * h.ten, a0: p.r0 * u, a1: p.r1 * u },
    rad: p.rad * u,
    glide: p.glide,
    sin: Math.min(0.95, p.sin),
    back: p.back,
    cav: p.cav * u,
    mw: p.mw,
    click: { g: p.kg, tau: p.kt, f: p.kf },
  };
  if (id === 'snare')
    drum.wires = {
      mass: p.wm,
      hold: p.wh,
      k: Math.min(p.wk, 1.2e9 * p.wm),
      tension: Math.min(p.wt, 4e8 * p.wm),
      loss: p.wl,
      out: p.wo * h.wire,
      lo: p.wlo,
      hi: p.whi,
      len: Math.min(0.95, p.wlen),
    };
  return [
    drum,
    { mass: p.mm, k: p.mk, p: 1.7, r: p.mr },
    { at: h.at, v: h.v, len: h.len ?? (len + 0.9) * Math.max(1, h.dur), seed: h.seed },
  ];
}

/** シンバルの計算に渡す値 */
export function plateOf(id: PlateId, h: Blow): [Cymbal, Tap] {
  const { p } = FITS[id],
    u = h.dur,
    k = h.grip,
    clamp: Clamp | undefined = k
      ? { loss: p[`cl${k}`] / u, lossHi: p[`ch${k}`] / u, lossLo: (p[`cw${k}`] ?? 0) / u, rattle: p[`ra${k}`] }
      : undefined;
  return [
    {
      ...PLATES[id],
      C: p.C * h.ten,
      ls: KNOTS.map((_, i) => p[`l${i}`] / u),
      soft: p.soft,
      flow: p.flow,
      pow: Math.min(3, p.pow),
      fp: p.fp,
      rlo: p.rlo,
      tilt: p.tilt,
      rough: p.rough,
      vary: Math.min(3, p.vary),
      spread: Math.min(0.8, p.spread),
      even: p.even,
      bell: Math.min(0.45, p.bell),
      dome: Math.max(1, p.dome),
    },
    {
      at: Math.min(0.98, h.at),
      v: h.v,
      len: h.len ?? (k === 1 ? 1 : k === 2 ? 2.2 : 5) * Math.max(1, u),
      seed: h.seed,
      tc: p.tc,
      r: p.r,
      click: p.click,
      ct: p.ct,
      clamp,
    },
  ];
}
