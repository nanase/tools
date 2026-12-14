/* 海辺: 空と海の青で自動補正が黄に転ぶ。白い帆を基準にする */
import type { Scene } from '../scene';
import { surface } from './surface';

export const SCENE: Scene = {
  id: 'beach',
  name: '海辺',
  pick: [565, 176],
  refs: [[565, 176, '白い帆']],
  ...surface('beach', { sail: 0.88 }, 0, (m, x, y, l, r, b) => {
    if (x > 380 && x < 660 && y < 283 && l > 155 && r > -18 && b < 24) return m.sail;
    return undefined;
  }),
};
