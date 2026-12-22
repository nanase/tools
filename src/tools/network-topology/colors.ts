/** 図の色。明るい配色では紙に描いた図、暗い配色では光るパケットに見えるよう、別々に決める。部品の色は style.css にある */
import { mixRgb, parseRgb } from '@lib/gfx/color';
import { clamp } from '@lib/num/clamp';

/** rgb(…) に不透明度を付ける */
export const fade = (rgb: string, a: number): string => rgb.replace('rgb(', 'rgba(').replace(')', `,${a})`);

const LIGHT = {
  /** パケットの重なりを光のように足すか。明るい地では白く飛ぶので足さない */
  glow: false,
  /** TTL の色。残りの割合が 0 → 1 の順 */
  ramp: ['#d4380d', '#d08700', '#0d946b', '#1a6bd0'],
  edge: 'rgb(140,152,160)',
  edgeDense: 'rgb(140,152,160)',
  edgeSel: '#38566a',
  edgeHover: '#15191c',
  edgeDown: '#d0476a',
  node: '#ffffff',
  nodeLine: '#6d7a84',
  /** 選んだノードと、その上の文字 */
  me: '#15191c',
  meInk: '#ffffff',
  /** 選んだノードが知っている相手。1・2・3 ホップ以上の順 */
  known: ['#8cc4ea', '#bcdcf2', '#dcecf7'],
  knownLine: '#2c78ab',
  ink: '#15191c',
  down: '#c01f48',
  downFill: '#fbe1e7',
  /** 手で故障させたノードの × */
  downInk: '#ffffff',
  ok: '#128452',
  lt: '#d4500a',
  strong: '#15191c',
  accent: '#bf4308',
};
export type Palette = typeof LIGHT;
const DARK: Palette = {
  glow: true,
  ramp: ['#ff8a3c', '#f6d743', '#4fd6a8', '#4aa8ff'],
  edge: 'rgb(84,108,124)',
  edgeDense: 'rgb(76,96,110)',
  edgeSel: '#9fb8c6',
  edgeHover: '#dfe7ec',
  edgeDown: '#d0476a',
  node: '#131a20',
  nodeLine: '#8296a3',
  me: '#e6e8e4',
  meInk: '#000000',
  known: ['#1f5c80', '#1b4258', '#1a313d'],
  knownLine: '#7cc4ee',
  ink: '#e6e8e4',
  down: '#ff6f8c',
  downFill: '#2a0e17',
  downInk: '#000000',
  ok: '#74dba4',
  lt: '#ff8a3c',
  strong: '#ffffff',
  accent: '#ff8a4c',
};

/** 今の配色の色。配色は site.css の color-scheme で見分ける */
export const palette = (): Palette =>
  getComputedStyle(document.documentElement).colorScheme === 'dark' ? DARK : LIGHT;

/** 残りの割合 x（0〜1）の色。rgb(r,g,b) */
export function ttlColor(p: Palette, x: number): string {
  const f = clamp(x, 0, 1) * (p.ramp.length - 1),
    i = Math.min(p.ramp.length - 2, Math.floor(f));
  return mixRgb(parseRgb(p.ramp[i]), parseRgb(p.ramp[i + 1]), f - i);
}
/** 左が満タン、右が 0 の見本 */
export const ttlGradient = (p: Palette): string =>
  `linear-gradient(90deg,${Array.from({ length: 9 }, (_, i) => ttlColor(p, 1 - i / 8)).join(',')})`;
