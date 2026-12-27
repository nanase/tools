/**
 * マスの色分け（崩壊の種類・半減期・核子あたりの結合エネルギー・発見された年）と凡例。色は design/pages/nuclide-chart.md の「色」
 */
import { type Group, grp, type Nuclide } from './data';
import { YEAR } from './format';

export type RGB = readonly [number, number, number];
export type Mode = 'decay' | 'half' | 'bind' | 'year';

export const MODES: readonly (readonly [Mode, string])[] = [
  ['decay', '崩壊の種類'],
  ['half', '半減期'],
  ['bind', '核子あたりの結合エネルギー'],
  ['year', '発見された年'],
];

/** 崩壊の種類のマスの色（どちらの配色でも同じ） */
export const CM: Readonly<Record<Exclude<Group, 'S'>, string>> = {
  'B-': '#8dbbe8',
  'B+': '#f2a7a4',
  A: '#f0d572',
  F: '#9ed3a0',
  p: '#cda4dd',
  n: '#86d3cc',
  U: '#d9dcd5',
};
/** 矢印・路線・マークの濃い色（明るい配色・暗い配色） */
const DEEP: Readonly<Record<Group, string>> = {
  'B-': '#2b6cb0',
  'B+': '#c0473f',
  A: '#a07a00',
  F: '#2f8a3c',
  p: '#8446a3',
  n: '#0f7f78',
  U: '#687078',
  S: '#15191c',
};
const DEEP_D: Readonly<Record<Group, string>> = {
  'B-': '#7db4ee',
  'B+': '#ff9a92',
  A: '#f0cf55',
  F: '#7ed087',
  p: '#d79aee',
  n: '#5fd6cc',
  U: '#a7afb5',
  S: '#f2f4ef',
};
export const deep = (g: Group, dark: boolean): string => (dark ? DEEP_D : DEEP)[g];

/** 値の分からないマスの色 */
export const UNKNOWN = '#b9beb8';

export const GROUPS: readonly (readonly [Group, string])[] = [
  ['S', '安定'],
  ['B-', 'β⁻ 崩壊'],
  ['B+', 'β⁺ 崩壊・電子捕獲'],
  ['A', 'α 崩壊'],
  ['p', '陽子放出'],
  ['n', '中性子放出'],
  ['F', '自発核分裂'],
];

export const hex = (c: string): RGB => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as unknown as RGB;
export const css = (a: RGB): string => `rgb(${a.map(Math.round).join(',')})`;
export const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v + (b[i] - v) * t) as unknown as RGB;

const ramp = (cs: readonly string[]) => {
  const a = cs.map(hex);
  return (t: number): RGB => {
    const x = Math.max(0, Math.min(1, t)) * (a.length - 1),
      i = Math.min(a.length - 2, Math.floor(x));
    return mix(a[i], a[i + 1], x - i);
  };
};
const R_HALF = ramp(['#fdf0cf', '#fbd79b', '#f1a77f', '#d97a83', '#a3629c', '#6a5797', '#3b4a80']),
  R_HALF_D = ramp(['#37304f', '#57406f', '#86507f', '#b9627a', '#e08a70', '#f0b25e', '#f7cf5f']),
  R_BIND = ramp(['#f6e3c8', '#e3e0a8', '#a9d3a0', '#62b79d', '#2f8f9b', '#2a6690', '#2c3f78']),
  R_YEAR = ramp(['#2c4a73', '#3f7f9c', '#6fb5a6', '#b7d9a3', '#f0e3a0', '#f0b27a', '#dd7d74']);

/** 半減期の色の範囲（log₁₀ 秒） */
export const HALF_RANGE = [-9, 18] as const;
export const halfT = (s: number): number => (Math.log10(s) - HALF_RANGE[0]) / (HALF_RANGE[1] - HALF_RANGE[0]);

const lum = (c: RGB): number => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
/** 面の色（site.css の --surface） */
export const surface = (dark: boolean): RGB => (dark ? [26, 30, 33] : [250, 251, 248]);
/** 安定な核種のマスの色 */
export const stableColor = (dark: boolean): RGB => (dark ? [240, 242, 236] : [43, 50, 56]);

/** マスの色 */
export function rgb(r: Nuclide, mode: Mode, dark: boolean): RGB {
  if (mode === 'half')
    return r.k === 'S' ? stableColor(dark) : r.s == null ? hex(UNKNOWN) : (dark ? R_HALF_D : R_HALF)(halfT(r.s));
  if (mode === 'bind') return r.be == null ? hex(UNKNOWN) : R_BIND((r.be - 6) / 2.8);
  if (mode === 'year') return r.y == null ? hex(UNKNOWN) : R_YEAR((r.y - 1900) / 120);
  return r.g === 'S' ? stableColor(dark) : hex(CM[r.g]);
}

/** 2 番目の崩壊の三角形の色（2 % 以上で、主な崩壊と組が違うとき）。なければ null */
export function second(r: Nuclide): string | null {
  const b = r.br[1];
  if (!b || b.p < 0.02) return null;
  const g = grp(b.m);
  return g === r.g || g === 'S' ? null : CM[g];
}

/** 色の上の文字の色 */
export const fg = (c: RGB): string => (lum(c) > 0.55 ? '#15191c' : '#fbfcf9');

const rampOf = (mode: Mode, dark: boolean) =>
  mode === 'half' ? (dark ? R_HALF_D : R_HALF) : mode === 'bind' ? R_BIND : R_YEAR;
/** 凡例のカラースケールのグラデーション */
export const rampCss = (mode: Mode, dark: boolean): string =>
  `linear-gradient(90deg,${Array.from({ length: 13 }, (_, i) => css(rampOf(mode, dark)(i / 12))).join(',')})`;

/** 凡例の色見本 [色, 名前] とカラースケール */
export type LegendItem =
  | { kind: 'swatch'; color: string; label: string }
  | { kind: 'tri'; a: string; b: string; label: string }
  | { kind: 'ramp'; bg: string; ticks: readonly (readonly [number | null, string])[] };

/** 色分けごとの凡例。ramp の ticks は [位置 0〜1（null は均等に並べる）, 文字] */
export function legendItems(mode: Mode, dark: boolean): LegendItem[] {
  const sw = (color: string, label: string): LegendItem => ({ kind: 'swatch', color, label });
  if (mode === 'decay')
    return [
      ...GROUPS.map(([g, t]) => sw(g === 'S' ? css(stableColor(dark)) : CM[g], t)),
      { kind: 'tri', a: CM['B-'], b: CM.A, label: 'マスの右下の三角形（分岐比が 2 番目の崩壊）' },
    ];
  if (mode === 'half') {
    const T: [number, string][] = [
      [1e-9, '1 ns'],
      [1e-3, '1 ms'],
      [60, '1 分'],
      [86400, '1 日'],
      [YEAR, '1 年'],
      [1e4 * YEAR, '1 万年'],
      [1e8 * YEAR, '1 億年'],
    ];
    return [
      { kind: 'ramp', bg: rampCss('half', dark), ticks: T.map(([s, l]) => [halfT(s), l] as const) },
      sw(css(stableColor(dark)), '安定'),
      sw(UNKNOWN, '半減期不明'),
    ];
  }
  if (mode === 'bind')
    return [
      {
        kind: 'ramp',
        bg: rampCss('bind', dark),
        ticks: [
          [null, '6.0'],
          [null, '7.4'],
          [null, '8.8 MeV'],
        ],
      },
      sw(UNKNOWN, '不明'),
    ];
  return [
    {
      kind: 'ramp',
      bg: rampCss('year', dark),
      ticks: [
        [null, '1900'],
        [null, '1960'],
        [null, '2020 年'],
      ],
    },
    sw(UNKNOWN, '不明'),
  ];
}
