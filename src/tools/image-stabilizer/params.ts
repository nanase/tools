/** 手ぶれ補正の入力の定義 */
import { type ParamDef, rangeFix, sigMinus, unitFormat } from '@lib/ui/param-def';
import type { PickItem } from '@lib/ui/pick-menu';
import { BIG, type Case, FAST_HZ } from './shake';
import { BASE_F } from './subjects';

const DENOMS = [
  1000, 800, 640, 500, 400, 320, 250, 200, 160, 125, 100, 80, 60, 50, 40, 30, 25, 20, 15, 13, 10, 8, 6, 5, 4, 3, 2,
] as const;
const SPEEDS = DENOMS.map((x) => 1 / x);
/** シャッター速度を「1/125」の形にする */
export const shutter = (s: number): string => `1/${Math.round(1 / s)}`;

export const F: ParamDef = {
  k: 'f',
  nm: 'f',
  sym: '<i>f</i>',
  name: '焦点距離',
  sub: '長いほど遠くを大きく写す。同じ揺れでも、像は焦点距離に比例して大きく動く。35 mm 判の値',
  unit: 'mm',
  min: BASE_F,
  max: 400,
  v: 200,
  list: [BASE_F, 70, 85, 100, 135, 200, 300, 400],
  log: true,
  snap: true,
  notation: 'plain',
  ph: '例 100',
  pre: [
    [50, '50', '標準'],
    [100, '100', '中望遠'],
    [200, '200', '望遠'],
    [400, '400', '超望遠'],
  ],
  format: unitFormat((v) => sigMinus(v, 3), 'mm'),
  fix: rangeFix(BASE_F, 400, (v) => `${v} mm`),
};
export const TE: ParamDef = {
  k: 'te',
  nm: 'Te',
  sym: '<i>T</i>',
  name: 'シャッター速度',
  sub: 'シャッターが開いて光を受ける時間。明るさは ISO 感度で合わせるので、写真の明るさは変わらない',
  unit: '秒',
  min: 1 / 1000,
  max: 1 / 2,
  v: 1 / 15,
  list: SPEEDS,
  log: true,
  snap: true,
  sig: 3,
  notation: 'plain',
  ph: '例 0.02',
  pre: [500, 125, 30, 8, 2].map((x): [number, string] => [1 / x, `1/${x}`]),
  format: { view: shutter, step: shutter, text: (v) => `${shutter(v)} 秒` },
  bad: '秒単位の数値を入力してください（例: 0.02）。',
  fix: (v) => {
    const near = SPEEDS.reduce((a, b) => (Math.abs(Math.log(b / v)) < Math.abs(Math.log(a / v)) ? b : a));
    return [
      near,
      Math.abs(near / v - 1) < 0.006 ? '' : `${sigMinus(v, 3)} 秒は選べないため ${shutter(near)} 秒にしました。`,
    ];
  },
};

export const CASES: readonly PickItem<Case>[] = [
  { v: 'hand', name: '手持ち', note: 'カメラを両手で構えて撮る' },
  { v: 'big', name: '大きな揺れ', note: `手持ちの ${BIG} 倍の揺れ。補正できる範囲を超える` },
  { v: 'fast', name: '細かく速い揺れ', note: `1 秒に ${FAST_HZ} 回の振動が加わり、補正が間に合わない` },
];
