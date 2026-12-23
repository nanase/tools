/**
 * バンド図の形。横は p 型（左）から n 型（右）への位置、縦は電子のエネルギー。
 * 立体の図と平面の図で共有する。長さの単位は立体の図の座標で、1 eV を UNIT にする
 */
import { clamp } from '@lib/num/clamp';
import { slopeHeight } from './circuit';
import { type Kind, photonEnergy } from './kinds';

/** 図の長さと奥行きの半分・発光層の幅の半分・坂の幅 */
export const HALF_X = 5.2,
  HALF_Z = 2.1,
  WELL = 0.95,
  RAMP = 1.05;
const UNIT = 1.02;
/** 発光層の外は、発光層よりバンドギャップが広い [eV] */
const WIDER = 0.42;

export interface Land {
  /** 坂の高さ */
  step: number;
  /** 発光層と、その外のバンドギャップ */
  gap: number;
  outer: number;
}
export function landOf(k: Kind, v: number): Land {
  const e = photonEnergy(k);
  return { step: clamp(slopeHeight(k, v), 0.07, 3.5) * UNIT, gap: e * UNIT, outer: (e + WIDER) * UNIT };
}
/** 左が +0.5、右が −0.5 で、発光層では 0 */
function tilt(x: number): number {
  const a = Math.abs(x),
    side = -Math.sign(x) * 0.5;
  if (a <= WELL) return 0;
  if (a >= WELL + RAMP) return side;
  const u = (a - WELL) / RAMP;
  return side * u * u * (3 - 2 * u);
}
const half = (l: Land, x: number): number => (Math.abs(x) <= WELL ? l.gap : l.outer) / 2;
/** 電子のいる上の段と、正孔のいる下の段の高さ */
export const upper = (l: Land, x: number): number => tilt(x) * l.step + half(l, x);
export const lower = (l: Land, x: number): number => tilt(x) * l.step - half(l, x);
