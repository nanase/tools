/** ドラムセットの楽器と叩く場所の一覧と、1 打の波形 */
import { cymbalWave } from './cymbal';
import { drumWave } from './drum';
import { applyEq } from './eq';
import { type Blow, drumOf, FITS, isDrum, type ModelId, plateOf } from './models';
import { applyTone, mixTone } from './tone';
import tones from './tone.json';

/** 音の種類: バスドラム・スネア（響き線あり・なし）・タム 2 つ・フロアタム・ハイハット（閉・半開・開・ペダル）・クラッシュ・ライド */
export type SoundId = 'k22' | 'sn' | 'sno' | 't1' | 't2' | 'fl' | 'hc' | 'hh' | 'ho' | 'hp' | 'cr' | 'rd';
export interface Sound {
  model: ModelId;
  grip?: number;
  /** 録音の楽器に対する直径と高さの倍率 */
  size?: number;
  ten?: number;
  v: Speeds;
}
/** 弱い・強いときの、ばちの速さ [m/s] */
type Speeds = readonly [number, number];
const KICK: Speeds = [1.547929013450835, 13.67819449524418],
  SNARE: Speeds = [1.1904362758035618, 6.440746781525064],
  SNARE_OFF: Speeds = [1.2785399766034957, 5.389405953361564],
  TOM: Speeds = [3.8468219082159885, 18.026657174584614],
  FLOOR: Speeds = [1.051622955353895, 5.9022838499079935],
  CLOSED: Speeds = [0.22928922306477137, 2.909897370685086],
  HALF: Speeds = [0.4571901241996042, 2.2425069794255976],
  OPEN: Speeds = [0.41959347891581916, 3.928890088376478],
  PEDAL: Speeds = [0.42378164302384697, 0.7000368319604916],
  CRASH: Speeds = [0.6792250527007496, 1.5704167661368484],
  RIDE: Speeds = [0.07021022872290449, 0.4615893782244273];
export const SOUNDS: Record<SoundId, Sound> = {
  k22: { model: 'kick', size: 1.257, ten: 0.84, v: KICK },
  sn: { model: 'snare', v: SNARE },
  sno: { model: 'snareoff', v: SNARE_OFF },
  t1: { model: 'htom', size: 0.833, ten: 0.98, v: TOM },
  t2: { model: 'htom', v: TOM },
  fl: { model: 'ltom', size: 1.16, ten: 0.95, v: FLOOR },
  hc: { model: 'hat', grip: 1, v: CLOSED },
  hh: { model: 'hat', grip: 2, v: HALF },
  ho: { model: 'hatopen', v: OPEN },
  hp: { model: 'pedal', grip: 1, v: PEDAL },
  cr: { model: 'crash', v: CRASH },
  rd: { model: 'ride', v: RIDE },
};

/** 変えられる値 */
export interface Tune {
  /** 高さ・余韻の長さ・響き線の強さの倍率 */
  ten: number;
  dur: number;
  wire: number;
}
export const PLAIN: Tune = { ten: 1, dur: 1, wire: 1 };

/** 強さ s（0〜1）での、ばちの速さ [m/s] */
export const speed = ({ v }: Sound, s: number): number => v[0] * (v[1] / v[0]) ** s;

/** 音色の補正の番号。太鼓とライドは、叩く場所で 2 つを混ぜる（中央寄り・縁寄りの番号と、それぞれの場所） */
type ToneId = keyof typeof tones;
const BLEND: Partial<Record<ModelId, readonly [ToneId, ToneId, number, number]>> = {
  snare: ['sn', 'sne', 0.1, 0.55],
  htom: ['ht', 'hte', 0.1, 0.55],
  ltom: ['lt', 'lte', 0.12, 0.55],
  ride: ['rb', 'rd', 0.2, 0.65],
};
const ONE: Partial<Record<ModelId, ToneId>> = {
  kick: 'kick',
  snareoff: 'sno',
  hatopen: 'ho',
  crash: 'cr',
  pedal: 'hp',
};
function toneOf({ model, grip }: Sound, s: number, at: number): number[] {
  const pair = BLEND[model];
  if (!pair) return mixTone(tones[ONE[model] ?? (grip === 1 ? 'hc' : 'hh')], s);
  const [mid, edge, a, b] = pair,
    u = Math.max(0, Math.min(1, (at - a) / (b - a))),
    e = mixTone(tones[edge], s);
  return mixTone(tones[mid], s).map((x, i) => x + (e[i] - x) * u);
}

const peak = (x: Float32Array): number => x.reduce((p, v) => Math.max(p, Math.abs(v)), 0);

/** 鳴り始めを先頭から 24 標本目にそろえ、そこまでを滑らかに立ち上げる（大きな値でいきなり始まると雑音が鳴る） */
function trim(x: Float32Array): Float32Array {
  const p = peak(x) * 0.05;
  let i = 0;
  while (i < x.length && Math.abs(x[i]) < p) i++;
  const o = new Float32Array(x.length - i + 24);
  for (let j = 0; j < o.length; j++)
    o[j] = (x[i - 24 + j] ?? 0) * (j < 32 ? 0.5 - 0.5 * Math.cos((Math.PI * j) / 32) : 1);
  return o;
}

export interface Wave {
  x: Float32Array;
  /** 残響の割合 */
  wet: number;
}
/** 1 打の波形。at は中心からの割合、s は強さ（0〜1）、seed は打ごとのわずかな違い */
export function wave(id: SoundId, at: number, s: number, seed: number, tune: Tune): Wave {
  const z = SOUNDS[id],
    fit = FITS[z.model],
    { size = 1 } = z,
    ten = (z.ten ?? 1) * tune.ten,
    blow: Blow = {
      ...tune,
      /* 同じ場所を同じ強さで叩いても、少しずつずれる */
      at: Math.max(0.03, at * (1 + 0.06 * (Math.sin(seed * 12.9898) * 0.5))),
      v: speed(z, s) * (1 + 0.05 * Math.sin(seed * 7.1)),
      seed: 3 + seed * 17,
      grip: z.grip,
      size,
      ten,
    };
  const raw = isDrum(z.model) ? drumWave(...drumOf(z.model, blow)) : cymbalWave(...plateOf(z.model, blow));
  const x = trim(applyTone(applyEq(trim(raw), fit.eq), toneOf(z, s, at), ten / size));
  /* 小さくなった終わりを切り、終わりを丸める */
  const floor = peak(x) * 0.0006;
  let n = x.length;
  while (n > 2400 && Math.abs(x[n - 1]) < floor) n--;
  const o = x.slice(0, n),
    fade = Math.min(4800, n >> 2),
    gain = fit.gain * (z.size ? (fit.gain2 ?? 1) : 1);
  for (let i = 0; i < fade; i++) o[n - 1 - i] *= i / fade;
  for (let i = 0; i < n; i++) o[i] *= gain;
  return { x: o, wet: fit.p.wet };
}
