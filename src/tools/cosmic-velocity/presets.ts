/** 初めの値・例・縮尺の段階 */
import type { PickItem } from '@lib/ui/pick-menu';
import { KPC, LY, R_E } from './space';
import type { Mode } from './speed';
import type { Aim } from './stage';

export const FIRST: Aim = { v: 7, angle: 30, alt: 0, way: 'with' };

export interface Preset extends PickItem {
  mode: Mode;
  speed: number;
  aim?: Omit<Aim, 'v'>;
}
const one = (v: string, name: string, speed: number, note: string, aim: Omit<Aim, 'v'>): Preset => ({
  v,
  name: `${name} ${speed.toFixed(speed < 100 ? 1 : 0)}`,
  note,
  mode: 'one',
  speed,
  aim,
});
const all = (v: string, name: string, speed: number, note: string): Preset => ({
  v,
  name: `${name} ${speed.toFixed(speed < 32 ? 1 : 0)}`,
  note,
  mode: 'all',
  speed,
});
export const PRESETS: readonly Preset[] = [
  one('drop', '高い所から落下', 6, '高度 500 km から水平に', { angle: 0, alt: 500, way: 'with' }),
  one('orbit', '地球を周回', 7.9, '地上から水平に', { angle: 0, alt: 0, way: 'with' }),
  one('moon', '月まで', 11.1, '地上から真上に', { angle: 90, alt: 0, way: 'with' }),
  one('leave', '太陽系から脱出', 16.7, '公転の向き', { angle: 45, alt: 0, way: 'with' }),
  one('stay', '太陽系に残る', 16.7, '公転と逆', { angle: 45, alt: 0, way: 'against' }),
  one('sun', '太陽に落下', 31.8, '公転と逆', { angle: 45, alt: 0, way: 'against' }),
  one('free', '銀河系から脱出', 300, '太陽系の公転の向き', { angle: 45, alt: 0, way: 'with' }),
  all('earth-all', '地球から脱出', 11.2, 'どの向きでも'),
  all('sun-half', '太陽系から脱出', 32, '半数の向き'),
  all('sun-all', '太陽系から脱出', 73, '公転と逆の向きでも'),
  all('galaxy-half', '銀河系から脱出', 500, '半数の向き'),
];
/** 今の値と同じ例。なければ空の文字列 */
export function presetOf(mode: Mode, a: Aim): string {
  const p = PRESETS.find((q) => {
    if (q.mode !== mode || q.speed !== a.v) return false;
    if (!q.aim) return true;
    /* 地球を離れない速さでは、地球を出る向きは関係しない */
    return q.aim.angle === a.angle && q.aim.alt === a.alt && (a.v < 11.2 || q.aim.way === a.way);
  });
  return p?.v ?? '';
}

/** 縮尺の段階。名前と、図の短い辺の半分の長さ [km] */
export const STOPS: readonly (readonly [string, number])[] = [
  ['大砲', 0.011],
  ['地球', R_E * 1.7],
  ['月', 5.2e5],
  ['地球の軌道', 2.1e8],
  ['海王星', 5.9e9],
  ['近い恒星', 5 * LY],
  ['銀河系', 16 * KPC],
];
const LO = Math.log(0.007),
  HI = Math.log(4e18);
/** 縮尺の、目盛りの上での位置（上端が 0、下端が 1） */
export const rulerAt = (scale: number): number => 1 - (Math.log(scale) - LO) / (HI - LO);

/** 高度のつまみの位置（0〜100）と高度 [km]。低い所を広く取る */
export const ALT_MAX = 6400;
export function toAltitude(x: number): number {
  const a = ALT_MAX * (x / 100) ** 2,
    s = a < 100 ? 10 : a < 1000 ? 50 : 100;
  return Math.round(a / s) * s;
}
export const altitudeKnob = (alt: number): number => Math.round(Math.sqrt(alt / ALT_MAX) * 100);
