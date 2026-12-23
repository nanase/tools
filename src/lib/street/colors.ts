/** 立体図の色。値は colors.css の --street-* にあり、明るい配色と暗い配色で分ける */
import { cssVars } from '@lib/ui/theme';

export type RGB = readonly [r: number, g: number, b: number];

const NAMES = [
  'sky',
  'grass',
  'grass-2',
  'walk',
  'walk-2',
  'road',
  'line',
  'kerb',
  'apron',
  'apron-2',
  'isle',
  'isle-2',
  'tree',
  'tree-2',
  'trunk',
  'pole',
  'sign',
  'glass',
  'bus',
  'bus-2',
  'legs',
  'skin',
  'pane',
] as const;
type Name = (typeof NAMES)[number];
/** 番号で選ぶ色。車・人の服・家の壁・屋根と、その数 */
const SETS = { car: 6, wear: 6, wall: 3, roof: 3 } as const;
type SetName = keyof typeof SETS;

export interface Palette {
  /** #rrggbb の文字列（地面の 2D の絵に使う） */
  css: Readonly<Record<Name, string>>;
  rgb: Readonly<Record<Name, RGB>>;
  sets: Readonly<Record<SetName, readonly RGB[]>>;
  /** 夜の絵にするか（家の窓を光らせる） */
  night: boolean;
  /** まわりの光・日の当たる側の光・影の濃さ */
  ambient: number;
  sun: number;
  shade: number;
}

/** #rrggbb を 0〜1 の 3 つの数にする */
export const rgb = (hex: string): RGB => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
/** 明るさを k 倍にする */
export const tone = (c: RGB, k: number): RGB => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];

export function readPalette(): Palette {
  const css = cssVars(),
    get = (name: string): string => css(`--street-${name}`, '#808080'),
    each = <T>(fn: (v: string) => T): Record<Name, T> =>
      Object.fromEntries(NAMES.map((n) => [n, fn(get(n))])) as Record<Name, T>,
    set = (name: SetName): RGB[] => Array.from({ length: SETS[name] }, (_, i) => rgb(get(`${name}-${i}`)));
  return {
    css: each((v) => v),
    rgb: each(rgb),
    sets: { car: set('car'), wear: set('wear'), wall: set('wall'), roof: set('roof') },
    night: css('--street-night') === '1',
    ambient: Number(css('--street-ambient', '0.66')),
    sun: Number(css('--street-sun', '0.42')),
    shade: Number(css('--street-shade', '0.24')),
  };
}
