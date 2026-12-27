/** 入力の定義と、選んで見られる見どころ */
import { linDef, type ParamDef } from '@lib/ui/param-def';
import type { PickItem } from '@lib/ui/pick-menu';
import type { Filter, ShadowOpt } from './engine';
import type { Scene } from './scenes';

const list = (d: Omit<ParamDef, 'fix'>): ParamDef => ({ ...d, snap: true, jump: 2 }) as ParamDef;
const BIASES = [0, 0.1, 0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 70, 100];
export const RES: ParamDef = list({
  k: 'res',
  nm: '解像度',
  sym: '',
  name: '解像度',
  sub: 'シャドウマップの一辺の画素数です。',
  unit: '画素',
  min: 32,
  max: 2048,
  v: 128,
  ph: '例 512',
  list: [32, 64, 128, 256, 512, 1024, 2048],
  log: true,
  notation: 'plain',
  pre: [
    [64, '64'],
    [128, '128'],
    [512, '512'],
    [2048, '2048'],
  ],
  inputmode: 'decimal',
});
export const BIAS: ParamDef = list({
  k: 'bias',
  nm: 'バイアス',
  sym: '',
  name: 'バイアス',
  sub: '点の深度から引く長さです。',
  unit: 'cm',
  min: 0,
  max: 100,
  v: 0.2,
  ph: '例 2',
  sign: 'nonneg',
  list: BIASES,
  notation: 'plain',
  pre: [
    [0, '0'],
    [1, '1'],
    [5, '5'],
    [20, '20'],
  ],
  inputmode: 'decimal',
});
export const KERN: ParamDef = list({
  k: 'kern',
  nm: 'PCF の範囲',
  sym: '',
  name: 'PCF の範囲',
  sub: '平均する正方形の一辺です。',
  unit: '画素',
  min: 3,
  max: 7,
  v: 3,
  ph: '例 5',
  list: [3, 5, 7],
  notation: 'plain',
  pre: [
    [3, '3'],
    [5, '5'],
    [7, '7'],
  ],
  inputmode: 'decimal',
});
export const EL: ParamDef = linDef({
  k: 'el',
  nm: '太陽の高さ',
  sym: '',
  name: '太陽の高さ',
  sub: '地平線からの角度です。',
  unit: '°',
  min: 5,
  max: 85,
  v: 42,
  ph: '例 45',
  step: 1,
  big: 5,
  notation: 'plain',
  pre: [
    [10, '10'],
    [45, '45'],
    [80, '80'],
  ],
  inputmode: 'decimal',
});
export const AZ: ParamDef = linDef({
  k: 'az',
  nm: '太陽の向き',
  sym: '',
  name: '太陽の向き',
  sub: '最初の視点の手前が 0° で、上から見て反時計回りに増えます。',
  unit: '°',
  min: 0,
  max: 360,
  v: 128,
  ph: '例 120',
  step: 2,
  big: 10,
  sign: 'nonneg',
  notation: 'plain',
  pre: [
    [0, '0'],
    [90, '90'],
    [180, '180'],
    [270, '270'],
  ],
  inputmode: 'decimal',
});
export const SUN: ParamDef = list({
  k: 'sun',
  nm: '太陽の視直径',
  sym: '',
  name: '太陽の視直径',
  sub: '地上から見た太陽の大きさです。実物は約 0.53° です。',
  unit: '°',
  min: 0,
  max: 8,
  v: 0.53,
  ph: '例 0.53',
  sign: 'nonneg',
  list: [0, 0.2, 0.53, 1, 1.5, 2, 3, 4, 6, 8],
  notation: 'plain',
  pre: [
    [0, '0'],
    [0.53, '0.53'],
    [2, '2'],
    [6, '6'],
  ],
  inputmode: 'decimal',
});
export const BULB: ParamDef = list({
  k: 'bulb',
  nm: '電球の直径',
  sym: '',
  name: '電球の直径',
  sub: '',
  unit: 'cm',
  min: 0,
  max: 20,
  v: 6,
  ph: '例 6',
  sign: 'nonneg',
  list: [0, 1, 2, 4, 6, 8, 10, 15, 20],
  notation: 'plain',
  pre: [
    [0, '0'],
    [2, '2'],
    [6, '6'],
    [15, '15'],
  ],
  inputmode: 'decimal',
});
export type PKey = 'res' | 'bias' | 'kern' | 'el' | 'az' | 'sun' | 'bulb';
export type Values = Record<PKey, number>;
export const FILTERS = [
  [0, 'なし'],
  [1, 'PCF'],
  [2, 'PCSS'],
] as const;

/** 見どころ。値は場面の広さに合わせて caseOpt が決める */
export type CaseId = 'jag' | 'acne' | 'pan' | 'pcf' | 'pcss' | 'good';
export const CASES: readonly PickItem<CaseId>[] = [
  { v: 'jag', name: 'エイリアシング', note: '粗い画素によるギザギザ' },
  { v: 'acne', name: 'シャドウアクネ', note: 'バイアス不足のしま模様' },
  { v: 'pan', name: 'ピーターパン現象', note: 'バイアス過大で離れた影' },
  { v: 'pcf', name: 'PCF', note: '比較の結果を平均したなめらかな縁' },
  { v: 'pcss', name: 'PCSS', note: '遮る物から遠い影ほど大きなぼけ' },
  { v: 'good', name: '乱れを抑えた設定', note: '細かい画素と適切なバイアス' },
];
export interface MapSetting {
  res: number;
  /** [cm] */
  bias: number;
  /** 面の傾きに応じてバイアスを足すか */
  slope: boolean;
  filter: Filter;
  kern: number;
}
export function caseOpt(id: CaseId, s: Scene): MapSetting {
  /** 1 枚に収める範囲の幅 [m] */
  const wide = s.light.kind === 'sun' ? s.light.cover : 5,
    near = (v: number): number => BIASES.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)),
    small = near(wide * 0.08);
  switch (id) {
    case 'jag':
      return { res: s.n / 2, bias: small, slope: true, filter: 0, kern: 3 };
    case 'acne':
      return { res: s.n / 2, bias: 0, slope: false, filter: 0, kern: 3 };
    case 'pan':
      return { res: s.n * 2, bias: near(wide * 8), slope: false, filter: 0, kern: 3 };
    case 'pcf':
      return { res: s.n / 2, bias: small, slope: true, filter: 1, kern: 5 };
    case 'pcss':
      return { res: Math.min(2048, s.n * 2), bias: small, slope: true, filter: 2, kern: 3 };
    default:
      return { res: 2048, bias: small, slope: true, filter: 2, kern: 3 };
  }
}
export const optOf = (v: Values, slope: boolean, filter: Filter, lamp: boolean): ShadowOpt => ({
  n: v.res,
  bias: v.bias / 100,
  slope: slope ? 1 : 0,
  filter,
  kern: v.kern,
  size: lamp ? v.bulb / 100 : v.sun,
});
