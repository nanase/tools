/** アナログの画面の線の色。暗い画面は光の色、明るい画面はインクの色にする */
import type { BeamOpt, RGB } from './beam';
import type { Tint } from './params';

/** #rrggbb を 0〜1 の 3 つにする */
export const rgb = (h: string): RGB => {
  const v = Number.parseInt(h.slice(1), 16);
  return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};
/** [暗い画面の色, 明るい画面の色]。p7 は残光の色 */
const COLORS: Record<Exclude<Tint, 'ch'>, readonly [string, string]> = {
  green: ['#4dff88', '#0b7a35'],
  blue: ['#6aa8ff', '#1d5fc4'],
  amber: ['#ffb03a', '#a85f00'],
  white: ['#e8f0ff', '#2a333a'],
  p7: ['#b9e84a', '#5d7d00'],
};
const P7_FLASH = ['#7ab8ff', '#1d5fc4'] as const;

/** 画面の地と CH の色（CSS の #rrggbb）から、描いた瞬間の光と残光の色を決める */
export function tintColors(
  tint: Tint,
  css: { screen: string; ch1: string; ch2: string },
): Pick<BeamOpt, 'flash' | 'trail' | 'light'> {
  const [r, g, b] = rgb(css.screen),
    light = 0.299 * r + 0.587 * g + 0.114 * b > 0.5,
    i = light ? 1 : 0;
  if (tint === 'ch') {
    const two = [rgb(css.ch1), rgb(css.ch2)] as const;
    return { flash: two, trail: two, light };
  }
  const c = rgb(COLORS[tint][i]),
    f = tint === 'p7' ? rgb(P7_FLASH[i]) : c;
  return { flash: [f, f], trail: [c, c], light };
}
