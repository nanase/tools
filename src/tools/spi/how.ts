/**
 * 「SPI のしくみ」の小さな図（ビルド時に SVG にする）。1 文字が 1 単位の時間で、'1' が High。
 * 押すと動く部品には spi-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）。
 * spi-k-q1〜q8 は、1 周の 65% を 8 つに分けた q 番目の時点で一度に切り替える
 */
import { miniSvg, stepPath } from '@lib/bus/mini';
import type { HowStep } from '@lib/ui/how';
import { chainFig, csFig, exchangeFig, orderFig, wiresFig } from './how-parts';

const U = 12,
  H = 14;
const steps = (s: string, y0: number): string => stepPath(s, y0, U, H);
/** 始めから順に引かれる線の属性（長さを 1 にして破線で隠す）。c は線の class、k は動きの時点の class */
const draw = (c: string, k = '') => `pathLength="1" class="${c} spi-k-draw${k ? ` ${k}` : ''}"`;
/**
 * 線の図。rows: [列, class]、mark: 縦の点線を置く単位の位置、txt: [位置, 文字]。
 * 線は左から引き、on[i] があれば i 番目の点線と文字をその class の時点で出す
 */
function mini(rows: [string, string][], mark: number[] = [], txt: [number, string][] = [], on: string[] = []): string {
  const w = rows[0][0].length * U + 8,
    h = rows.length * (H + 8) + 14;
  const k = (i: number) => (on[i] ? ` spi-k-fade ${on[i]}` : '');
  const mk = mark.map((x, i) => `<path d="M${4 + x * U} 2V${h - 12}" class="sp-l0 sp-dash${k(i)}"/>`).join('');
  const tx = txt.map(([x, t], i) => `<text x="${4 + x * U}" y="${h - 2}" class="sp-mt${k(i)}">${t}</text>`).join('');
  return miniSvg(
    'sp-mini',
    w,
    h,
    `${mk}${rows.map(([s, c], i) => `<path d="${steps(s, 4 + i * (H + 8))}" ${draw(c)}/>`).join('')}${tx}`,
  );
}
const LATE = miniSvg(
  'sp-mini',
  150,
  66,
  `<path class="sp-l1" d="M4 24H40V3H76V24H112V3H146"/><path ${draw('sp-ls')} d="M4 33H62L66 44H146"/><path class="sp-l0 sp-dash" d="M40 1V48M76 1V48"/><path ${draw('sp-l0', 'spi-k-e2')} d="M40 49V53M40 51H62M62 49V53"/><circle cx="76" cy="44" r="3" class="sp-fw spi-k-pop"/><text x="51" y="64" class="sp-mt spi-k-fade spi-k-e2">遅れ</text>`,
);

/** 押すと動く。anim は動きの 1 周の秒数 */
export const HOW: readonly HowStep[] = [
  {
    h: '4 本の線',
    fig: wiresFig(),
    anim: 4,
    p: 'クロックの SCK、データの MOSI と MISO、相手を選ぶ CS の 4 本でつなぎます。',
  },
  { h: 'CS で選ぶ', fig: csFig(), anim: 3.5, p: 'CS は機器ごとに 1 本あり、Low にした 1 台だけが応答します。' },
  {
    h: 'シフトレジスタの交換',
    fig: exchangeFig(),
    anim: 4.5,
    p: '1 クロックで 1 ビットずつ送り合い、8 クロックでマスタとスレーブのバイトが入れ替わります。',
  },
  {
    h: '出すエッジと読むエッジ',
    fig: mini(
      [
        ['00110011001', 'sp-l1'],
        ['11100001111', 'sp-lm'],
      ],
      [2, 6],
      [
        [2, '読む'],
        [6, '読む'],
      ],
      ['spi-k-q2', 'spi-k-q5'],
    ),
    anim: 4.5,
    p: 'ビットはクロックの一方のエッジで出して反対のエッジで読み取ります。',
  },
  {
    h: '4 つのモード',
    fig: mini(
      [
        ['0011001100', 'sp-l1'],
        ['1100110011', 'sp-l1'],
      ],
      [2, 4],
      [
        [2, 'CPHA 0'],
        [4.6, '1'],
      ],
      ['spi-k-q2', 'spi-k-q4'],
    ),
    anim: 4.5,
    p: 'CPOL が待機中の SCK のレベル（High か Low）を、CPHA が読むエッジを決めます。',
  },
  {
    h: 'ビットの順',
    fig: orderFig(),
    anim: 4.5,
    p: '多くの機器は MSB（最上位ビット）から送り、このツールではマスタだけ LSB（最下位ビット）からに変えられます。',
  },
  {
    h: 'デイジーチェーン',
    fig: chainFig(),
    anim: 4.5,
    p: '押し出されたバイトが次の機器へ移り、全体が 1 本の長いシフトレジスタになります。',
  },
  {
    h: 'MISO の遅れ',
    fig: LATE,
    anim: 4.5,
    p: 'SCK が機器に届いて MISO が戻るまでの遅れが半周期を超えるとマスタはビットを読み違えます。',
  },
];
