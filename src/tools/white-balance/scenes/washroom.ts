/* 洗面所: 青いタイルと紺の棚ばかりで、写真全体の平均で合わせる自動補正がだまされる */
import type { Scene } from '../scene';
import { surface } from './surface';
import data from './washroom.txt?raw';

export const SCENE: Scene = {
  id: 'washroom',
  name: '洗面所',
  pick: [681, 146],
  refs: [[681, 146, '白いタオル']],
  ...surface(data, { sink: 0.86, towel: 0.84, chrome: 0.5 }, 0, (m, x, y, l, r, b) => {
    if (x > 616 && x < 761 && y > 45 && y < 272 && b < 31 && r < 18) return m.towel;
    if (y > 241 && y < 377 && x > 199 && x < 598 && l > 131 && Math.abs(r) < 9 && Math.abs(b) < 11) return m.sink;
    if (x > 372 && x < 432 && y > 119 && y < 242 && Math.abs(r) < 6 && Math.abs(b) < 6) return m.chrome;
    return undefined;
  }),
};
