/** SPI のページの図で共通の色と文字（色はサイトとページの変数から読む） */

import { cssVars } from '@lib/ui/theme';
import type { Bit } from './bus';

export const COL = {
  ch1: '',
  ch2: '',
  ink: '',
  ink2: '',
  ink3: '',
  screen: '',
  grid: '',
  grid2: '',
  sink: '',
  warn: '',
  m: '',
  s: '',
  onm: '',
  ons: '',
  mono: 'monospace',
  sans: 'sans-serif',
};
export function readCols(root: Element): void {
  const v = cssVars(root);
  Object.assign(COL, {
    ch1: v('--ch1'),
    ch2: v('--ch2'),
    ink: v('--ink'),
    ink2: v('--ink-2'),
    ink3: v('--ink-3'),
    screen: v('--screen'),
    grid: v('--grid'),
    grid2: v('--grid-2'),
    sink: v('--screen-ink'),
    warn: v('--warn'),
    m: v('--bus-m'),
    s: v('--bus-s'),
    onm: v('--bus-on-m'),
    ons: v('--bus-on-s'),
    mono: v('--mono') || 'monospace',
    sans: v('--sans') || 'sans-serif',
  });
}
/** バスの図と「しくみ」の図の IC（手前を切った立体図）の面の色。テーマで変えない */
export const IC = {
  roof: '#4a525a',
  front: '#2a3036',
  side: '#1b2024',
  rim: '#6a747c',
  well: '#0f1316',
  floor: '#39424a',
} as const;
/** ビットのマスの手前の面で、マスの色を黒へ寄せる割合 */
export const CELL_SHADE = 0.38;
export type G = CanvasRenderingContext2D;
export const font = (g: G, px: number, w = 500, mono = false) => {
  g.font = `${w} ${px}px ${mono ? COL.mono : COL.sans}`;
};
/** 語りの色: m マスタ、s スレーブ、x 失敗 */
export const sayColor = (w: 'm' | 's' | 'x' | null): string =>
  w === 'm' ? COL.m : w === 's' ? COL.s : w === 'x' ? COL.warn : '';
export const lineCol = () => ({ cs: COL.ch2, sck: COL.ch1, mosi: COL.m, miso: COL.s });

export const bad = (b: Bit) => !!b.why || !!b.wrong;
