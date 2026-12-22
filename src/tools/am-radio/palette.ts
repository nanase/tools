/** 絵の色。サイトの色（site.css）と景色の色（style.css の --am-*）を、配色が変わるたびに読み直す */

import { mix, parseRgb } from '@lib/gfx/color';
import { clamp } from '@lib/num/clamp';
import { cssVars } from '@lib/ui/theme';

const NAMES = {
  surface: '--surface',
  line: '--line',
  line2: '--line-2',
  ink: '--ink',
  ink2: '--ink-2',
  ink3: '--ink-3',
  accent: '--accent',
  ch1: '--ch1',
  ch2: '--ch2',
  warn: '--warn',
  screen: '--screen',
  grid: '--grid',
  grid2: '--grid-2',
  screenInk: '--screen-ink',
  vfCh2: '--vf-ch2',
  vfAccent: '--vf-accent',
  mono: '--mono',
  sans: '--sans',
  hud: '--am-hud',
  nightTop: '--am-ntop',
  nightBottom: '--am-nbot',
  dayTop: '--am-dtop',
  dayBottom: '--am-dbot',
  dusk: '--am-dusk',
  star: '--am-star',
  layerD: '--am-d',
  layerE: '--am-e',
  layerF: '--am-f',
  land: '--am-land',
  wet: '--am-wet',
  dry: '--am-dry',
  city: '--am-city',
  sea: '--am-sea',
  sea2: '--am-sea2',
  soil: '--am-soil',
  soil2: '--am-soil2',
  building: '--am-bld',
  building2: '--am-bld2',
  window: '--am-win',
  tree: '--am-tree',
  cloud: '--am-cloud',
  bolt: '--am-bolt',
  glow: '--am-glow',
  person: '--am-person',
  mark: '--am-mark',
  white: '--am-white',
} as const;

export type Palette = Record<keyof typeof NAMES, string> & { dark: boolean };

export function readPalette(): Palette {
  const css = cssVars(),
    names = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, css(v)])) as Record<
      keyof typeof NAMES,
      string
    >;
  return { ...names, dark: getComputedStyle(document.documentElement).colorScheme.includes('dark') };
}

/** 色 c を不透明度 a（0〜1）にした rgb() */
export function rgba(c: string, a: number): string {
  const [r, g, b] = parseRgb(c);
  return `rgb(${r} ${g} ${b} / ${clamp(a, 0, 1).toFixed(3)})`;
}

/** a と b を u（0〜1 に収める）で混ぜた色 */
export const mixColor = (a: string, b: string, u: number): string => mix(a, b, clamp(u, 0, 1));

/** 字の書体。font はサイトの --sans か --mono */
export const font = (family: string, size: number, weight = 600): string => `${weight} ${size}px ${family}`;
