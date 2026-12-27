/** 選べる場面。既定の条件から変える所だけを書く。DOM に依存しない */
import {
  cloneSetup,
  derive,
  fixAshore,
  makeCoast,
  SETUP_DEFAULTS,
  type Setup,
  type StationB,
  type StationC,
} from './setup';

/** 場面で変える所 */
export type SceneSet = Partial<Omit<Setup, 'b' | 'c'>> & { b?: Partial<StationB>; c?: Partial<StationC> };

export interface Scene {
  name: string;
  set: SceneSet;
}

export const SCENES: readonly Scene[] = [
  { name: '近くの局', set: { pl: 20, hour: 12 } },
  { name: '昼の遠くの局', set: { pl: 500, hour: 12 } },
  { name: '夜の遠くの局', set: { pl: 500, hour: 22 } },
  { name: '夕方のフェージング', set: { pl: 150, hour: 16.25 } },
  { name: '夜の同じ周波数の局', set: { pl: 30, hour: 22, b: { on: true, pkW: 300, p: 530, deg: 330 } } },
  { name: '隣の局のピー音', set: { pl: 100, hour: 12, c: { on: true, p: 140 }, ifbw: 10000 } },
  { name: '家電の雑音とバーアンテナ', set: { pl: 80, hour: 12, antDeg: 140, buzz: true } },
  { name: '鉄筋の建物の奥', set: { pl: 60, hour: 12, wall: 'rcDeep' } },
  { name: '夏の雷', set: { pl: 100, hour: 15, month: 7, storm: true } },
  { name: '海を越える電波', set: { pl: 300, hour: 12, ground: 'cross' } },
  { name: '変調度 130 %', set: { pl: 20, hour: 12, m: 1.3, limit: false, compTarget: 0.5 } },
];

/**
 * i 番目の場面の条件を返す（新しい物）。海岸はその場面の A 局と人の間に決め、塔を岸へ寄せる（保存から読み直す readSetup と同じ位置にする。
 * 場面で切っている B 局・C 局も寄せるので、あとで出しても海の上に立たない）
 */
export function sceneSetup(i: number): Setup {
  const s = cloneSetup(SETUP_DEFAULTS),
    { b, c, ...rest } = SCENES[i].set;
  Object.assign(s, rest);
  if (b) Object.assign(s.b, b);
  if (c) Object.assign(s.c, c);
  s.coast = makeCoast(s);
  fixAshore(s);
  return derive(s);
}
