/** かめの響きの計算を、画面を止めずに行う */
import { type Modes, modes } from './cavity';
import type { Wall } from './mesh';

export interface Job {
  wall: Wall;
  fmax: number;
  h: number;
}
self.onmessage = (e: MessageEvent<Job>) => {
  const { wall, fmax, h } = e.data;
  self.postMessage(modes(wall, fmax, h) satisfies Modes);
};
