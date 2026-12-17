/**
 * 論理ゲートのしくみの札（見出し・小さな図（SVG）・一言）。押すと動く部品には lgt-k-* を付ける
 * （動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { miniGate } from './svg';

/** 小さな NOR（左端 40、高さ 16） */
const nor = (y: number): string =>
  `<path class="gb" d="M40 ${y - 8}Q52 ${y - 8} 60 ${y}Q52 ${y + 8} 40 ${y + 8}Q44 ${y} 40 ${y - 8}Z"/><circle class="gb" cx="62.5" cy="${y}" r="2.5"/>`;
const fig = (s: string): string => `<svg class="lg-mini" viewBox="0 0 120 64" aria-hidden="true">${s}</svg>`;
/** 左から引かれる線（長さを 1 にして破線で隠す）。k は引く速さを決めるクラス（style.css） */
const draw = (c: string, k: string, d: string): string =>
  `<path class="${c} lgt-k-draw ${k}" pathLength="1" d="${d}"/>`;
/** 真理値表の入力と出力の列（i 行目に lgt-k-r{i}・lgt-k-r{i}y を付け、入力の後に出力を出す） */
const ROWS = [
  [19, '0 0', '0'],
  [33, '0 1', '1'],
  [47, '1 0', '1'],
] as const;
const table = (): string =>
  ROWS.map(([y, ab], i) => `<text class="ht lgt-k-r${i + 1}" x="30" y="${y}">${ab}</text>`).join('') +
  ROWS.map(
    ([y, , o], i) => `<text class="ht${o === '1' ? ' on' : ''} lgt-k-r${i + 1}y" x="84" y="${y}">${o}</text>`,
  ).join('');

const RAW: readonly HowStep[] = [
  {
    h: '0 と 1',
    fig: fig(
      `<path class="hg" d="M18 14H112M18 50H112"/>${draw('lg-hw on', 'lgt-k-bit', 'M18 14H46V50H76V14H112')}<text class="ht" x="13" y="18" text-anchor="end">1</text><text class="ht" x="13" y="54" text-anchor="end">0</text>`,
    ),
    anim: 4,
    p: '電圧の高い状態を 1（H）、低い状態を 0（L）として扱います。',
  },
  {
    h: '真理値表',
    fig: fig(`<path class="hg" d="M14 8H106M14 22H106M14 36H106M14 50H106M70 8V58"/>${table()}`),
    anim: 4.5,
    p: '入力のすべての組み合わせとそのときの出力を並べた表が真理値表です。',
  },
  {
    h: '2 種類の記号',
    fig: fig(`${miniGate('or', 10, 32)}${miniGate('or', 70, 32, 'jis')}`),
    p: 'ゲートの記号には形で表す MIL 記号と四角に記号を書く JIS 記号があります。',
  },
  {
    h: '論理式',
    fig: fig(
      '<text class="hb" x="60" y="40" text-anchor="middle">Y = A · <tspan text-decoration="overline">B</tspan></text>',
    ),
    p: '論理式では「·」が AND、「+」が OR、上の線が NOT、「⊕」が XOR を表します。',
  },
  {
    h: '万能ゲート',
    fig: fig(`${miniGate('nand', 8, 20)}${miniGate('nand', 8, 46)}${miniGate('nand', 66, 33)}`),
    p: 'NAND だけか NOR だけを組み合わせればどのゲートも作れます。',
  },
  {
    h: '組み合わせ回路と順序回路',
    fig: fig(
      `<path class="lg-hw" d="M14 12H41M14 52H41M65 16H112M65 48H112"/>${draw('lg-hw', 'lgt-k-fb', 'M84 16V30H34V44H41')}${draw('lg-hw', 'lgt-k-fb', 'M90 48V34H28V20H41')}${nor(16)}${nor(48)}`,
    ),
    anim: 4,
    p: '今の入力だけで決まるのが組み合わせ回路、前の状態も使うのが順序回路です。',
  },
  {
    h: '伝搬遅延',
    fig: fig(
      `<path class="hg" d="M34 8V58M58 8V58"/>${draw('lg-hw', 'lgt-k-pda', 'M8 44H34V16H112')}${draw('lg-hw on', 'lgt-k-pdy', 'M8 50H58V22H112')}`,
    ),
    anim: 4.5,
    p: '入力が変わってから出力が変わるまでにはわずかな遅れがあります。',
  },
  {
    h: 'ハザード',
    fig: fig(
      `<path class="hg" d="M50 2V62M62 2V62"/>${draw('lg-hw', 'lgt-k-hza', 'M8 6H50V18H112')}${draw('lg-hw', 'lgt-k-hzb', 'M8 38H62V26H112')}${draw('lg-hw on', 'lgt-k-hzy', 'M8 46H50V58H62V46H112')}<rect class="hz lgt-k-hz" x="46" y="42" width="20" height="20" rx="3"/>`,
    ),
    anim: 4.5,
    p: '経路ごとの遅れの差で出力が一瞬だけ誤った値になることがあります。',
  },
];

/** 図の地: paper は波形や表の白い紙、bench は回路の作業台（ライトテーマで白） */
const KIND: Record<string, 'paper' | 'bench'> = {
  '0 と 1': 'paper',
  真理値表: 'paper',
  '2 種類の記号': 'bench',
  万能ゲート: 'bench',
  組み合わせ回路と順序回路: 'bench',
  伝搬遅延: 'paper',
  ハザード: 'paper',
};
export const HOW: readonly HowStep[] = RAW.map((s) => ({
  ...s,
  fig: KIND[s.h] ? s.fig?.replace('class="lg-mini"', `class="lg-mini lg-mini-${KIND[s.h]}"`) : s.fig,
}));
