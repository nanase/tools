/** シリアル通信のページ（I2C・SPI など）が共有する、入力の定義の部品 */

import type { ParamDef } from '../ui/param-def';
import { hex } from './format';

/** 単位を付けず、数をそのまま出す表記 */
export const plain = { input: String, view: String, step: String, text: String };

/** 選択肢: [値, 表示] か [値, 表示, 説明] */
export type Opt = readonly (readonly [string, string] | readonly [string, string, string])[];

/** データの 1 バイト。欄は 16 進、入力は 10 進 */
export const byteParam = <K extends string>(k: K, nm: string, v: number): ParamDef & { k: K } => ({
  k,
  nm,
  sym: '',
  name: nm,
  sub: '',
  unit: '',
  min: 0,
  max: 255,
  v,
  ph: '例 42',
  lin: { step: 1, big: 16 },
  sign: 'nonneg',
  notation: 'plain',
  inputmode: 'decimal',
  format: { input: String, view: hex, step: hex, text: (x) => `${hex(x)}（${x}）` },
  bad: '0〜255 の数値を入力してください（例: 42）。',
  pre: [
    [0, '0x00'],
    [42, '0x2A'],
    [128, '0x80'],
    [255, '0xFF'],
  ],
});
