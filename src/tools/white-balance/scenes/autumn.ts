/* 紅葉の林: 赤や黄の葉で自動補正が青に転ぶ。右手の白樺の幹を基準にする */
import type { Scene } from '../scene';
import { surface } from './surface';

export const SCENE: Scene = {
  id: 'autumn',
  name: '紅葉の林',
  pick: [604, 245],
  refs: [[604, 245, '白樺の幹']],
  ...surface('autumn', { birch: 0.8 }, 0, (m, x, y, l, r, b) => {
    if (x > 530 && x < 680 && y < 455 && l > 145 && r < 18 && b > -18) return m.birch;
    return undefined;
  }),
};
