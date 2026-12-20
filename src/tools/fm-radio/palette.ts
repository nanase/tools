/** 絵の色。サイトの色（site.css）と景色の色（style.css の --fr-*）を、配色が変わるたびに読み直す */
import { cssVars } from '@lib/ui/theme';

export type Rgb = readonly [number, number, number];

const SITE = {
  surface: '--surface',
  line2: '--line-2',
  ink: '--ink',
  ink2: '--ink-2',
  ink3: '--ink-3',
  accent: '--accent',
  ch1: '--fr-ch1',
  ch2: '--ch2',
  warn: '--warn',
  screen: '--screen',
  grid: '--grid',
  grid2: '--grid-2',
  screenInk: '--screen-ink',
  mono: '--mono',
  sans: '--sans',
  sky0: '--fr-sky0',
  sky1: '--fr-sky1',
  far0: '--fr-far0',
  far1: '--fr-far1',
  soil: '--fr-soil',
  soil2: '--fr-soil2',
  turf: '--fr-turf',
  building: '--fr-bld',
  building2: '--fr-bld2',
  window: '--fr-win',
  tree: '--fr-tree',
  wall: '--fr-wall',
  sea: '--fr-sea',
  sea2: '--fr-sea2',
  snow: '--fr-snow',
  sum: '--fr-sum',
  diff: '--fr-dif',
  hud: '--fr-hud',
  halo: '--fr-halo',
} as const;

export type Palette = Record<keyof typeof SITE, string> & {
  dark: boolean;
  /** 波紋と濃淡に使う A 局・B 局の色 */
  a: Rgb;
  b: Rgb;
};

/** #rrggbb を 0〜255 の 3 つの数にする */
export const rgbOf = (hex: string): Rgb => {
  const at = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16);
  return [at(1), at(3), at(5)];
};

export function readPalette(): Palette {
  const css = cssVars(),
    names = Object.fromEntries(Object.entries(SITE).map(([k, v]) => [k, css(v)])) as Record<keyof typeof SITE, string>;
  return {
    ...names,
    dark: getComputedStyle(document.documentElement).colorScheme.includes('dark'),
    a: rgbOf(names.ch2),
    b: rgbOf(names.accent),
  };
}
