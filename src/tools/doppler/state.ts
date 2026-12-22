/** ドップラー効果のページの設定と、そこから決まる音の値。DOM に触らない */
import { absorption, soundSpeed } from '@lib/audio/air';
import { ampDb } from '@lib/num/db';
import { minus } from '@lib/num/format';
import { ampFactor, type Emission } from './kin';
import type { PropSet } from './prop';
import { engineRpm, HORN, SIREN, type SourceId, sourceOf } from './sources';

/** 聞き手の耳の高さ [m] */
export const EAR = 1.5;

export interface Settings {
  src: SourceId;
  /** 音源の速さ・聞き手の速さ [m/s] */
  v: number;
  u: number;
  /** すれ違う距離 [m]・正弦波の周波数 [Hz]・気温 [°C]・湿度 [%] */
  dist: number;
  tone: number;
  temp: number;
  rh: number;
  /** 空気の吸収・地面の反射 */
  absorb: boolean;
  ground: boolean;
}

export const speedOfSound = (s: Settings): number => soundSpeed(s.temp);

/** ワークレットへ送る伝わり方の設定 */
export function propSet(s: Settings): PropSet {
  const { h, r0 } = sourceOf(s.src);
  return {
    c: speedOfSound(s),
    air: { t: s.temp, rh: s.rh },
    absorb: s.absorb,
    ground: s.ground ? 1 : 0,
    hs: h,
    hl: EAR,
    r0,
  };
}

/** 計算結果の周波数の基準 [Hz]: サイレンはピー、警笛は高い音、エンジンは点火の周波数 */
export function refFreq(s: Settings): number {
  if (s.src === 'siren') return SIREN.hi;
  if (s.src === 'horn') return HORN.hi;
  if (s.src === 'engine') return engineRpm(s.v).rpm / 120;
  return s.tone;
}

/** 音源の出す周波数 [Hz] のすべて（低い順） */
export function tones(s: Settings): number[] {
  if (s.src === 'siren') return [SIREN.lo, SIREN.hi];
  if (s.src === 'horn') return [HORN.lo, HORN.hi];
  return [refFreq(s)];
}

/** 鳴り始めから t [s] に音源が出している周波数 [Hz]。サイレンはピーとポーを交互に、警笛は 2 つを同時に出す */
export function emitted(s: Settings, t: number): number[] {
  if (s.src !== 'siren') return tones(s);
  const p = 2 * SIREN.half;
  return [((t % p) + p) % p < SIREN.half ? SIREN.hi : SIREN.lo];
}

/** 直接音の音圧レベル [dB]（距離・動く点音源の (1 − M_r)⁻²・空気の吸収。地面の反射は入れない） */
export function level(s: Settings, e: Emission): number {
  const { db, r0 } = sourceOf(s.src),
    loss = s.absorb ? absorption(refFreq(s) * Math.abs(e.ratio), { t: s.temp, rh: s.rh }) * e.r : 0;
  return db + ampDb(Math.abs(ampFactor(e.r, e.mr, r0))) - loss;
}

/** 周波数などの数の表記。100 以上は整数、10 以上は小数 1 桁 */
export function num(v: number): string {
  const a = Math.abs(v);
  return minus(a >= 100 ? String(Math.round(v)) : a >= 10 ? v.toFixed(1) : String(Number(v.toPrecision(2))));
}
