/** 図の色。値は style.css の --ev-* にあり、行き先の階の色だけここで作る */
import { linearToSrgb, parseRgb } from '@lib/gfx/color';
import { clamp } from '@lib/num/clamp';
import type { RGB } from '@lib/street/colors';
import { cssVars } from '@lib/ui/theme';

const NAMES = ['slab', 'wall', 'window', 'shaft', 'car', 'frame', 'glass', 'skin', 'lamp', 'ground'] as const;
export interface Palette {
  c: Readonly<Record<(typeof NAMES)[number], RGB>>;
  /** 行き先の階の色 */
  floor: readonly RGB[];
  /** 向きによらない明るさと、光の当たる面に足す明るさ */
  lit: readonly [ambient: number, sun: number];
}

const rgb = (s: string): RGB => {
  const [r, g, b] = parseRgb(s);
  return [r / 255, g / 255, b / 255];
};
export const mix = (a: RGB, b: RGB, k: number): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
export const cssRgb = (c: RGB): string => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`;

/** oklch → sRGB（0〜1）。はみ出した成分は切る */
export function oklch(L: number, C: number, H: number): RGB {
  const h = (H * Math.PI) / 180,
    a = C * Math.cos(h),
    b = C * Math.sin(h),
    l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3,
    g = (x: number): number => clamp(linearToSrgb(x), 0, 1);
  return [
    g(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    g(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** 上の階の色。低い階から順に黄・赤・紫・青で、低い階ほど少し明るい */
export const floorHue = (f: number, floors: number, L: number, C: number): RGB => {
  const u = floors > 1 ? (f - 1) / (floors - 1) : 0;
  return oklch(L + 0.12 * (1 - u) ** 3, C, (448 - u * 225) % 360);
};

export function readPalette(floors: number): Palette {
  const css = cssVars(),
    n = (k: string): number => Number(css(`--ev-${k}`)),
    [L, C] = [n('l'), n('c')];
  return {
    c: Object.fromEntries(NAMES.map((k) => [k, rgb(css(`--ev-${k}`))])) as Record<(typeof NAMES)[number], RGB>,
    floor: Array.from({ length: floors + 1 }, (_, f) => (f ? floorHue(f, floors, L, C) : rgb(css('--ev-home')))),
    lit: [n('ambient'), n('sun')],
  };
}
