/** 雪の結晶のページの入力の定義 */
import { minus } from '@lib/num/format';
import { type ParamDef, rangeFix } from '@lib/ui/param-def';
import { G_MAX, G_MIN, T_MAX, T_MIN } from './physics';

export type PKey = 't' | 'g' | 'amp';

/** 初めの条件: 温度 [°C]・余分な水蒸気 [g/m³]・形の乱れ [%] */
export const START = { t: -15, g: 0.2, amp: 25 } as const;
export const T_STEP = 0.5;
export const G_STEP = 0.01;

const degrees = (v: number): string => minus((-v).toFixed(1)),
  vapor = (v: number): string => v.toFixed(2);

export const PARAMS: readonly (ParamDef & { k: PKey })[] = [
  {
    /* 図の横軸と同じく右ほど冷たくするため、値は氷点下の度数（−15 °C なら 15）で持つ */
    k: 't',
    nm: '温度',
    sym: '<i>T</i>',
    name: '温度',
    sub: '結晶のまわりの空気の温度です。',
    unit: '°C',
    min: -T_MAX,
    max: -T_MIN,
    v: -START.t,
    ph: '例 −15',
    lin: { step: T_STEP, big: 5 },
    sign: 'any',
    notation: 'plain',
    format: { input: degrees, step: degrees, text: (v) => `${degrees(v)} °C` },
    /* 度数の上限が温度の下限にあたるので、メッセージの「上限」と「下限」を入れ替える */
    fix(v) {
      const [w, why] = rangeFix(-T_MAX, -T_MIN, (x) => `${degrees(x)} °C`, T_STEP)(Math.abs(v));
      return [w, why.replace(/[上下](?=限)/, (c) => (c === '上' ? '下' : '上'))];
    },
    pre: [
      [2, '−2'],
      [5, '−5'],
      [15, '−15'],
      [20, '−20'],
      [30, '−30'],
    ],
  },
  {
    k: 'g',
    nm: '余分な水蒸気',
    sym: 'Δ<i>ρ</i>',
    name: '余分な水蒸気',
    sub: '空気 1 m³ が含む水蒸気のうち、氷が育ちも減りもしない量を超えた分です。結晶はこの分を取り込んで育ちます。',
    unit: 'g/m³',
    min: G_MIN,
    max: G_MAX,
    v: START.g,
    ph: '例 0.2',
    lin: { step: G_STEP, big: 0.05 },
    notation: 'plain',
    format: { input: vapor, step: vapor, text: (v) => `${vapor(v)} g/m³` },
    fix: rangeFix(G_MIN, G_MAX, (v) => `${vapor(v)} g/m³`, G_STEP),
    pre: [
      [0.05, '0.05'],
      [0.1, '0.10'],
      [0.2, '0.20'],
      [0.3, '0.30'],
    ],
    inputmode: 'decimal',
  },
  {
    k: 'amp',
    nm: '形の乱れ',
    sym: '<i>ε</i>',
    name: '形の乱れ',
    sub: '枝ごとの育ち方の違いの大きさです。0 % では 6 本の枝がまったく同じ形に育ちます。',
    unit: '%',
    min: 0,
    max: 100,
    v: START.amp,
    ph: '例 25',
    lin: { step: 5, big: 25 },
    sign: 'nonneg',
    notation: 'plain',
    pre: [
      [0, '0'],
      [25, '25'],
      [50, '50'],
      [100, '100'],
    ],
    inputmode: 'decimal',
  },
];
