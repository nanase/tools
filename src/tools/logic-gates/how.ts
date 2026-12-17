/**
 * 論理ゲートのしくみの札（見出し・小さな図（SVG）・一言）。押すと動く部品には lgt-k-* を付ける
 * （動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { miniGate } from './svg';

/** 小さな NOR（左端 40、高さ 16） */
const nor = (y: number): string =>
  `<path class="gb" d="M40 ${y - 8}Q52 ${y - 8} 60 ${y}Q52 ${y + 8} 40 ${y + 8}Q44 ${y} 40 ${y - 8}Z"/><circle class="gb" cx="62.5" cy="${y}" r="2.5"/>`;
/** 小さな NAND（左端 x、中心 y、高さ 16） */
const nand = (x: number, y: number): string =>
  `<path class="gb" d="M${x} ${y - 8}H${x + 10}A8 8 0 0 1 ${x + 10} ${y + 8}H${x}Z"/><circle class="gb" cx="${x + 20.5}" cy="${y}" r="2.5"/>`;
const fig = (s: string): string => `<svg class="lg-mini" viewBox="0 0 120 64" aria-hidden="true">${s}</svg>`;
/** 左から引かれる線（長さを 1 にして破線で隠す）。k は引く速さを決めるクラス（style.css） */
const draw = (c: string, k: string, d: string): string =>
  `<path class="${c} lgt-k-draw ${k}" pathLength="1" d="${d}"/>`;
/** 真理値表の入力と出力の列（i 行目に lgt-k-r{i}・lgt-k-r{i}y を付け、入力の後に出力を出す） */
const ROWS = [
  [24.5, '0 0', '0'],
  [35.5, '0 1', '1'],
  [46.5, '1 0', '1'],
  [57.5, '1 1', '1'],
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
    fig: fig(
      `<path class="hg" d="M14 4H106M14 15H106M14 26H106M14 37H106M14 48H106M14 59H106M70 4V59"/><text class="ht lgt-th" x="30" y="13.5">A B</text><text class="ht lgt-th" x="84" y="13.5">Y</text>${table()}`,
    ),
    anim: 5,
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
      '<text class="hb" x="60" y="38" text-anchor="middle">Y = A·<tspan text-decoration="overline">B</tspan> + (C⊕D)</text>',
    ),
    p: '論理式では「·」が AND、「+」が OR、上の線が NOT、「⊕」が XOR を表します。',
  },
  {
    h: '万能ゲート',
    fig: fig(
      `${draw('lg-hw', 'lgt-k-w1', 'M12 16H22V12H30')}${draw('lg-hw', 'lgt-k-w1b', 'M22 16V20H30')}${draw('lg-hw', 'lgt-k-w1', 'M12 48H22V44H30')}${draw('lg-hw', 'lgt-k-w1b', 'M22 48V52H30')}<circle class="lgt-dot lgt-k-j" cx="22" cy="16" r="2"/><circle class="lgt-dot lgt-k-j" cx="22" cy="48" r="2"/>${draw('lg-hw', 'lgt-k-w2', 'M53 16H64V28H76')}${draw('lg-hw', 'lgt-k-w2', 'M53 48H64V36H76')}${draw('lg-hw', 'lgt-k-w3', 'M99 32H108')}${nand(30, 16)}${nand(30, 48)}${nand(76, 32)}<text class="ht" x="9" y="20" text-anchor="end">A</text><text class="ht" x="9" y="52" text-anchor="end">B</text><text class="ht" x="111" y="36">Y</text><text class="lgt-lb lgt-k-or" x="88" y="54" text-anchor="middle">= OR</text>`,
    ),
    anim: 4.5,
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
      `<path class="hg" d="M46 4V52M70 4V52"/>${draw('lg-hw', 'lgt-k-pda', 'M28 24H46V8H114')}${draw('lg-hw on', 'lgt-k-pdy', 'M28 48H70V32H114')}<g class="lgt-k-dl"><path class="lgt-ar" d="M49 58H67"/><path class="lgt-arh" d="M46 58L51 55V61ZM70 58L65 55V61Z"/></g><text class="lgt-lb" x="3" y="20">入力</text><text class="lgt-lb" x="3" y="44">出力</text>`,
    ),
    anim: 4.5,
    p: '入力が変わってから出力が変わるまでにはわずかな遅れがあります。',
  },
  {
    h: 'ハザード',
    fig: fig(
      `<path class="hg" d="M50 2V62M62 2V62"/>${draw('lg-hw', 'lgt-k-hza', 'M14 6H50V18H112')}${draw('lg-hw', 'lgt-k-hzb', 'M14 38H62V26H112')}${draw('lg-hw on', 'lgt-k-hzy', 'M14 46H50V58H62V46H112')}<rect class="hz lgt-k-hz" x="46" y="42" width="20" height="20" rx="3"/><text class="ht" x="3" y="16">A</text><text class="ht" x="3" y="36">B</text><text class="ht on" x="3" y="56">Y</text>`,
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
