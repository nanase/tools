/** SPI のページの配線図の入口。中身（view.ts）を作り、図の幅に合う配置で描く */

import { parseRgb } from '@lib/gfx/color';
import { surface } from '@lib/gfx/wave-canvas';
import { drawBoard } from './board';
import type { Sim } from './bus';
import { COL } from './paint';
import { busView } from './view';

export function drawBus(c: HTMLCanvasElement, s: Sim, pt: number): void {
  const sf = surface(c);
  if (!sf) return;
  drawBoard(sf.g, sf.w, sf.h, busView(s, pt), {
    dark: parseRgb(COL.screen || '#000')[0] < 128,
    sans: COL.sans,
    mono: COL.mono,
  });
}
