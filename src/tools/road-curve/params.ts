/** 選べる条件と例 */
import { linDef, type ParamDef } from '@lib/ui/param-def';
import type { Pace } from './drive';
import type { CourseId, ShapeId } from './line';

type Key = 'v' | 'r' | 'l' | 'hand' | 'vol';
const def = <T extends Key>(k: T, o: Omit<Parameters<typeof linDef>[0], 'k' | 'sym'>): ParamDef & { k: T } => ({
  ...linDef({ ...o, k, sym: '' }),
  k,
});
/** 道路構造令の最小値を、設計速度の名前で説明する */
const least = (v: number, kmh: number): [number, string, string] => [
  v,
  String(v),
  `設計速度 ${kmh} km/h の道路の最小値`,
];
/** 値をそのまま書くプリセット */
const plainPre = (...v: number[]): [number, string][] => v.map((q) => [q, String(q)]);

export const V = def('v', {
  nm: '速度',
  name: '車の速度',
  sub: 'カーブの手前での速度です。2 台とも同じ値になります。',
  unit: 'km/h',
  min: 30,
  max: 120,
  v: 60,
  ph: '例 60',
  step: 1,
  big: 10,
  pre: plainPre(40, 60, 80, 100, 120),
});
export const R = def('r', {
  nm: '半径',
  name: 'カーブの半径',
  sub: '小さいほどきついカーブになります。',
  unit: 'm',
  min: 40,
  max: 800,
  v: 150,
  ph: '例 150',
  step: 10,
  big: 50,
  pre: [least(60, 40), least(150, 60), least(280, 80), least(460, 100), least(710, 120)],
});
export const L = def('l', {
  nm: '緩和曲線の長さ',
  name: '緩和曲線の長さ',
  sub: '直線と円弧をつなぐ区間の長さです。長いほどカーブが少しずつきつくなります。',
  unit: 'm',
  min: 5,
  max: 150,
  v: 50,
  ph: '例 50',
  step: 5,
  big: 20,
  pre: [least(35, 40), least(50, 60), least(70, 80), least(85, 100), least(100, 120)],
});
export const HAND = def('hand', {
  nm: 'ハンドル操作の時間',
  name: 'ハンドル操作の時間',
  sub: 'ハンドルを切り終えるまでの時間です。0 にすると一瞬で切ります。',
  unit: '秒',
  min: 0,
  max: 2,
  v: 1,
  ph: '例 1',
  step: 0.1,
  big: 0.5,
  pre: plainPre(0, 0.5, 1, 2),
});
export const VOL = def('vol', {
  nm: '音量',
  name: '音量',
  sub: '「音」をオンにしたときの音量です。',
  unit: 'dB',
  min: -40,
  max: 0,
  v: -15,
  ph: '例 -15',
  step: 1,
  big: 5,
  pre: [],
});

export const SHAPES: readonly (readonly [ShapeId, string])[] = [
  ['arc', '円弧だけ'],
  ['spiral', '緩和曲線つき'],
  ['full', '緩和曲線だけ'],
  ['tight', '途中できつくなる'],
];
export const nameOf = (s: ShapeId): string => SHAPES.find(([k]) => k === s)?.[1] ?? '';

export type RoadId = 'dry' | 'wet';
/** タイヤと路面の摩擦係数 */
export const MU: Record<RoadId, number> = { dry: 0.7, wet: 0.4 };

/** 例が決める条件。a・b は左と右のカーブの形 */
export interface Setup {
  v: number;
  r: number;
  l: number;
  road: RoadId;
  course: CourseId;
  pace: Pace;
  a: ShapeId;
  b: ShapeId;
}
const plain = { road: 'dry', course: 'bend', pace: 'keep', a: 'arc', b: 'spiral' } as const;
export const EXAMPLES: readonly (Setup & { name: string })[] = [
  { ...plain, name: '60 km/h の右カーブ', v: 60, r: 150, l: 50 },
  { ...plain, name: 'S 字カーブ', v: 60, r: 150, l: 50, course: 's' },
  { ...plain, name: '高速道路のゆるいカーブ', v: 100, r: 460, l: 85 },
  { ...plain, name: '濡れた路面', v: 84, r: 150, l: 50, road: 'wet' },
  { ...plain, name: '速度が高すぎるとき', v: 110, r: 150, l: 50 },
  { ...plain, name: 'カーブの手前で減速', v: 110, r: 150, l: 50, pace: 'slow' },
  { ...plain, name: '途中できつくなるカーブ', v: 60, r: 100, l: 40, a: 'tight' },
];
/** 例のどれとも違う条件 */
export const OWN = -1;
