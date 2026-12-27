import { volParam } from '@lib/audio/listen-params';
import type { ParamDef } from '@lib/ui/param-def';

export const HZ: ParamDef & { k: 'hz' } = {
  k: 'hz',
  nm: '周波数',
  sym: '',
  name: '周波数',
  sub: '鳴らす音が「正弦波」のときの周波数',
  unit: 'Hz',
  min: 20,
  max: 1000,
  v: 50,
  ph: '例 50',
  list: [
    20, 22, 25, 28, 31, 35, 39, 41, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 125, 140, 160, 180, 200, 225, 250, 300,
    350, 400, 450, 500, 600, 700, 800, 1000,
  ],
  log: true,
  bad: '数値を入力してください（例: 50）。',
  pre: [
    [30, '30'],
    [50, '50'],
    [100, '100'],
    [200, '200'],
  ],
};
export const VOL = volParam(-14);
