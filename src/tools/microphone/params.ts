import { volParam } from '@lib/audio/listen-params';
import type { ParamDef } from '@lib/ui/param-def';

export const HZ: ParamDef & { k: 'hz' } = {
  k: 'hz',
  nm: '周波数',
  sym: '',
  name: '周波数',
  sub: '「正弦波」で鳴らす音の周波数',
  unit: 'Hz',
  min: 50,
  max: 15000,
  v: 2000,
  ph: '例 2000',
  list: [
    50, 60, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300,
    8000, 10000, 12500, 15000,
  ],
  log: true,
  bad: '数値を入力してください（例: 2000）。',
  pre: [
    [100, '100'],
    [1000, '1k'],
    [2000, '2k'],
    [10000, '10k'],
  ],
};
export const VOL = volParam(-12);
/** 口からマイクの膜までの距離 */
export const CM: ParamDef & { k: 'cm' } = {
  k: 'cm',
  nm: '口からの距離',
  sym: '',
  name: '口からの距離',
  sub: '口からマイクの膜までの距離',
  unit: 'cm',
  min: 5,
  max: 200,
  v: 30,
  ph: '例 30',
  list: [5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200],
  log: true,
  bad: '数値を入力してください（例: 30）。',
  pre: [
    [5, '5'],
    [10, '10'],
    [30, '30'],
    [100, '100'],
  ],
};
