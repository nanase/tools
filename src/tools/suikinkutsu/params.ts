/** 条件の数値の行。長さはかめの内側で測る */
import { outVol } from '@lib/music/play-params';
import { linDef } from '@lib/ui/param-def';

export type JarKey = 'dia' | 'hgt' | 'wat' | 'gap';
export const DIA = linDef({
  k: 'dia',
  nm: '最大内径',
  sym: '2<i>a</i>',
  name: '最大内径',
  sub: '最も広い部分の内側の幅',
  unit: 'cm',
  min: 20,
  max: 90,
  v: 36,
  ph: '例 45',
  step: 1,
  big: 5,
  pre: [20, 36, 60, 90].map((v) => [v, String(v)] as [number, string]),
});
export const HGT = linDef({
  k: 'hgt',
  nm: '高さ',
  sym: '<i>H</i>',
  name: 'かめの高さ',
  sub: '内側の下端から天井まで',
  unit: 'cm',
  min: 24,
  max: 90,
  v: 42,
  ph: '例 50',
  step: 1,
  big: 5,
  pre: [24, 42, 60, 90].map((v) => [v, String(v)] as [number, string]),
});
export const WAT = linDef({
  k: 'wat',
  nm: '水の深さ',
  sym: '<i>w</i>',
  name: '水の深さ',
  sub: '排水管の高さで決まる',
  unit: 'cm',
  min: 2,
  max: 18,
  v: 5,
  ph: '例 8',
  step: 0.5,
  big: 2,
  pre: [2, 5, 10, 18].map((v) => [v, String(v)] as [number, string]),
});
export const GAP = linDef({
  k: 'gap',
  nm: '間隔',
  sym: '<i>T</i>',
  name: 'しずくの間隔',
  sub: 'しずくが落ちてから次が落ちるまでの平均',
  unit: 's',
  min: 0.4,
  max: 8,
  v: 2,
  ph: '例 1.5',
  step: 0.1,
  big: 1,
  pre: [0.6, 1, 2, 5].map((v) => [v, String(v)] as [number, string]),
});
export const VOL = { ...outVol(-8), sub: 'スピーカへの出力レベル' };
