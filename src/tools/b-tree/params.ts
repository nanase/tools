/** B木のページの入力の定義（速さ・キーの数・音量）。速さと音量の行は lib/algo/params.ts で、音量の既定値だけ変える */
import { VOL as SHARED_VOL, SLOW_SPEED } from '@lib/algo/params';
import type { ParamDef } from '@lib/ui/param-def';

export type Key = 'sp' | 'n' | 'vol';

const plain = { input: String, view: String, step: String, text: String };

export const SPEED: ParamDef & { k: Key } = SLOW_SPEED;
export const VOL: ParamDef & { k: Key } = { ...SHARED_VOL, v: -4 };

/** 31 個で 3 段になる。255 個は次数を上げて全体の形を見るため */
export const SIZE: ParamDef & { k: Key } = {
  k: 'n',
  nm: 'キーの数',
  sym: '',
  name: 'キーの数',
  sub: '',
  unit: '個',
  min: 7,
  max: 255,
  v: 31,
  ph: '例 31',
  list: [7, 15, 31, 63, 127, 255],
  snap: true,
  notation: 'plain',
  format: plain,
  pre: [],
};
