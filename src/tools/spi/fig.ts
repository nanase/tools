/** SPI のページの配線図の入口: 画面の幅で、横に並べる形と縦に積む形を選ぶ */

import { surface } from '@lib/gfx/wave-canvas';
import type { Sim } from './bus';
import { busChainCol, busCSCol, COL_W } from './column';
import { busChain, busCS } from './row';

export function drawBus(c: HTMLCanvasElement, s: Sim, pt: number): void {
  const sf = surface(c);
  if (!sf) return;
  sf.g.clearRect(0, 0, sf.w, sf.h);
  if (sf.w < COL_W) (s.chain ? busChainCol : busCSCol)(sf.g, s, pt, sf.w, sf.h);
  else (s.chain ? busChain : busCS)(sf.g, s, pt, sf.w, sf.h);
}
