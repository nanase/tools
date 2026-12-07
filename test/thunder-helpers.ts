import { soundSpeed } from '../src/lib/audio/air';
import type { Branch } from '../src/tools/thunder/channel';
import { SCENE0, type Scene } from '../src/tools/thunder/path';
import { FS } from './helpers/audio';

export { FS };
export const C = soundSpeed(20);

/** 真っすぐな折れ線 */
export const line = (a: [number, number, number], b: [number, number, number], e = 5e5, n = 20): Branch => {
  const p = new Float64Array(3 * (n + 1));
  for (let k = 0; k <= n; k++) for (let j = 0; j < 3; j++) p[3 * k + j] = a[j] + ((b[j] - a[j]) * k) / n;
  return { p, e, k: 0, t: 0 };
};
/** 反射も影もない場面 */
export const FREE: Scene = { ...SCENE0, ground: 0, hillH: 0, lapse: 0 };
