/** 入力の選択肢と数値の定義 */
import type { ParamDef } from '@lib/ui/param-def';

/** 表示する図。ページの data-scene とそろえる */
export type Scene = 'pad' | 'cut' | 'cmp';
export const SCENES = [
  ['pad', '画面'],
  ['cut', '断面'],
  ['cmp', '方式の比較'],
] as const;
export const KINDS = [
  ['finger', '指'],
  ['thin', '薄い手袋'],
  ['thick', '厚い手袋'],
  ['pen', '樹脂のペン'],
  ['water', '水滴'],
] as const;
export const GAP_MAX = 5;
export const GAP: ParamDef & { k: 'gap' } = {
  k: 'gap',
  nm: 'パネルとの距離',
  sym: '',
  name: 'パネルとの距離',
  sub: '触れるものとパネルの表面の間隔',
  unit: 'mm',
  min: 0,
  max: GAP_MAX,
  v: 0,
  ph: '例 0.5',
  lin: { step: 0.1, big: 1 },
  bad: '数値を入力してください（例: 0.5）。',
  pre: [
    [0, '0'],
    [0.5, '0.5'],
    [1, '1'],
    [3, '3'],
  ],
};
