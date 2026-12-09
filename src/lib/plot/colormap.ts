/** スペクトログラムの色表: 強度の弱い順に並べた 6 色（CSS の --sg0〜--sg5）をつないだ 256 段 */
import { $ } from '../ui/dom';
import { cssVars } from '../ui/theme';

/** 色表の段数。LUT は段ごとに R・G・B の 3 バイト */
export const LUT_STEPS = 256;

/** 弱い順の色（R・G・B の 0〜255。2 色以上）を直線でつないだ 256 段。i 段目の色は lut[i * 3 .. i * 3 + 2] */
export function lutOfStops(stops: readonly (readonly number[])[]): Uint8Array {
  const lut = new Uint8Array(LUT_STEPS * 3),
    last = stops.length - 1;
  for (let i = 0; i < LUT_STEPS; i++) {
    const t = (i / (LUT_STEPS - 1)) * last,
      j = Math.min(last - 1, Math.floor(t)),
      u = t - j;
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = Math.round(stops[j][c] + (stops[j + 1][c] - stops[j][c]) * u);
  }
  return lut;
}

/** root（要素かセレクタ）の CSS 変数 --sg0〜--sg5（#rrggbb）から色表を作る */
export function sgLut(root: Element | string): Uint8Array {
  const v = cssVars(typeof root === 'string' ? $(root) : root);
  return lutOfStops(
    [0, 1, 2, 3, 4, 5].map((i) => {
      const h = v(`--sg${i}`).replace('#', '');
      return [0, 2, 4].map((o) => Number.parseInt(h.slice(o, o + 2), 16));
    }),
  );
}
