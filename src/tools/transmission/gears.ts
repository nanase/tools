/** 変速機のページの図: 軸に並ぶ歯車の表と、今の動き（横のずれ・回転数・状態）。展開図（section.ts）と歯車の横の動きの図（slide.ts）で使う */

import type { St } from './fig';
import type { Snap } from './model';

type Kind = 'free' | 'slide' | 'fix';
export interface GearDef {
  k: string;
  g: number;
  /** 軸に沿った範囲。右がクラッチ側 */
  x: [number, number];
  z: number;
  r: number;
  kind: Kind;
}
export const MAIN: GearDef[] = [
  { k: 'M4', g: 4, x: [32, 41], z: 26, r: 26.0, kind: 'free' },
  { k: 'M2', g: 2, x: [47, 56], z: 20, r: 19.6, kind: 'slide' },
  { k: 'M3', g: 3, x: [62, 71], z: 20, r: 23.3, kind: 'free' },
  { k: 'M1', g: 1, x: [77, 86], z: 14, r: 14.3, kind: 'fix' },
];
export const CNT: GearDef[] = [
  { k: 'C4', g: 4, x: [32, 41], z: 24, r: 24.0, kind: 'fix' },
  { k: 'C2', g: 2, x: [47, 56], z: 31, r: 30.4, kind: 'free' },
  { k: 'C3', g: 3, x: [62, 71], z: 23, r: 26.7, kind: 'slide' },
  { k: 'C1', g: 1, x: [77, 86], z: 35, r: 35.7, kind: 'free' },
];
const KIND: Record<Kind, string> = { free: '空転するギア', slide: 'スライドするギア', fix: '軸に固定のギア' };
/** 軸の間隔と、ドグの長さ（軸に沿った向き） */
export const GAP = 50,
  DOG_L = 4;
/** ドグの中心の半径 */
export const dogR = (g: GearDef): number => (g.k[0] === 'M' ? 9.8 : 13.35);
const PATH_OF: Record<number, string[]> = {
  1: ['M1', 'C1', 'C3'],
  2: ['M2', 'C2', 'C3'],
  3: ['M2', 'M3', 'C3'],
  4: ['M2', 'M4', 'C4'],
};
export const MESH_OF: Record<number, [string, string]> = {
  1: ['M1', 'C1'],
  2: ['M2', 'C2'],
  3: ['M3', 'C3'],
  4: ['M4', 'C4'],
};
/** 歯車の横のずれ（滑らない歯車は 0） */
export const slideOf = (f: Snap, k: string): number => (k === 'M2' ? -f.fm * 5 : k === 'C3' ? -f.fc * 5 : 0);
export function rpmOf(f: Snap, k: string): number {
  if (k === 'M3') return (f.crpm * 23) / 20;
  if (k === 'M4') return (f.crpm * 24) / 26;
  if (k === 'C1') return (f.mrpm * 14) / 35;
  if (k === 'C2') return (f.mrpm * 20) / 31;
  return k[0] === 'M' ? f.mrpm : f.crpm;
}
/** 軸と歯車の状態。path は伝達経路の色を使うか */
export function gearStates(f: Snap, path: boolean): { m: St; c: St; pow: boolean; of: (k: string) => St } {
  const pow = f.gear > 0 && Math.abs(f.Tmp) > 0.25,
    st = (on: boolean, spin: boolean): St => (on && path ? 'pow' : on || spin ? 'spin' : 'stop');
  return {
    m: st(pow, Math.abs(f.mrpm) > 5),
    c: st(pow, f.crpm > 2),
    pow,
    of: (k) => st(pow && PATH_OF[f.gear].includes(k), Math.abs(rpmOf(f, k)) > 2),
  };
}
/** 吹き出しの名前と、補足の初めの語 */
export const gearName = (g: GearDef): string =>
  `${g.k[0] === 'M' ? 'メイン' : 'カウンター'}シャフトの ${g.g} 速ギア ${g.z}T`;
export const kindName = (g: GearDef): string => KIND[g.kind];
