/* 色見本: 明暗の地図には紙の質感と陰影だけを残し、各面の反射率には元の 24 色を使う */
import type { Scene } from '../scene';
import { CHART } from '../spectrum';
import { surface } from './surface';

const patches = Object.fromEntries(CHART.map((s, i) => [`c${i}`, s]));
const rows = [93, 182, 268, 355];

export const SCENE: Scene = {
  id: 'chart',
  name: '色見本',
  pick: [128, 355],
  refs: [[128, 355, '白の見本']],
  ...surface('chart', patches, 0, (m, x, y) => {
    const col = Math.round((x - 128.5) / 110);
    if (col < 0 || col >= 6 || Math.abs(x - 128.5 - col * 110) > 49.5) return undefined;
    const row = Math.floor((y - 49) / 88);
    if (row < 0 || row >= 4 || Math.abs(y - (rows[row] as number) - 0.5) > 37.5) return undefined;
    return m[`c${row * 6 + col}`];
  }),
};
