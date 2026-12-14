/* 水槽: 青緑の水で自動補正がピンクに転ぶ。水を通さずに見える白い台を基準にする */
import type { Scene } from '../scene';
import { surface } from './surface';

export const SCENE: Scene = {
  id: 'aquarium',
  name: '水槽',
  pick: [134, 407],
  refs: [[134, 407, '水槽の台']],
  ...surface('aquarium', { cab: 0.86 }, 0, (m, _x, y) => (y >= 377 ? m.cab : undefined)),
};
