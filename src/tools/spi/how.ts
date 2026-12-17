/**
 * 「SPI のしくみ」の小さな図（ビルド時に SVG にする）。1 文字が 1 単位の時間で、'1' が High。
 * 押すと動く部品には spi-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）。
 * spi-k-q1〜q8 は、1 周の 65% を 8 つに分けた q 番目の時点で一度に切り替える
 */
import { stepPath } from '@lib/bus/mini';
import type { HowStep } from '@lib/ui/how';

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
  return `<svg class="sp-mini" viewBox="0 0 ${w} ${h}" aria-hidden="true">${mk}${rows.map(([s, c], i) => `<path d="${steps(s, 4 + i * (H + 8))}" ${draw(c)}/>`).join('')}${tx}</svg>`;
}
/**
 * 2 段のレジスタ（上がマスタ、下がスレーブ）。左の矢印が下、右の矢印が上で、上の段は左へ、下の段は右へ送る。
 * cells は上 8 個・下 8 個の [スレーブの色か, 切り替わる時点（spi-k-q の番号。0 は動かさない）]。それまでは反対の色で見せる
 */
function reg(top: [boolean, number][], bot: [boolean, number][]): string {
  const cell = (x: number, y: number, [s, q]: [boolean, number]) =>
    `<rect x="${x}" y="${y}" width="13" height="16" class="${s ? 'sp-fs' : 'sp-fm'}${q ? ` ${s ? 'spi-k-fs' : 'spi-k-fm'} spi-k-q${q}` : ''}"/>`;
  let s =
    '<svg class="sp-mini" viewBox="0 0 150 66" aria-hidden="true"><path class="sp-l0" d="M14 16H6V50H14M136 16H144V50H136"/>';
  for (let k = 0; k < 8; k++) s += cell(16 + k * 15, 8, top[k]) + cell(16 + k * 15, 42, bot[k]);
  return `${s}<path class="sp-l0" d="M3 30l3 4 3-4M141 36l3-4 3 4"/></svg>`;
}
/** 送る順。MSB の側から 1 ビットずつ MOSI へ出す。番号は送る順で、押すと MSB の側から 1 つずつ出る */
const ORDER = `<svg class="sp-mini" viewBox="0 0 150 66" aria-hidden="true"><path class="sp-lm" d="M38 34H6"/><path class="sp-lm spi-ah" d="M10 31l-4 3 4 3"/><text x="21" y="28" class="sp-mt spi-st">MOSI</text>${Array.from(
  { length: 8 },
  (_, k) =>
    `<rect x="${40 + k * 13}" y="26" width="12" height="16" class="sp-fm"/><text x="${46 + k * 13}" y="20" class="sp-mt spi-k-fade spi-k-q${k + 1}">${k + 1}</text>`,
).join('')}<text x="46" y="56" class="sp-mt">MSB</text><text x="137" y="56" class="sp-mt">LSB</text></svg>`;
/** 矢じり（線の向き）。a は出る時点の class */
const head = (c: string, d: string, a = '') => `<path class="${c} spi-ah${a ? ` spi-k-fade ${a}` : ''}" d="${d}"/>`;
const WIRES = `<svg class="sp-mini" viewBox="0 0 150 66" aria-hidden="true"><rect x="6" y="6" width="32" height="54" class="sp-box"/><rect x="112" y="6" width="32" height="54" class="sp-box"/><text x="22" y="33" class="sp-mt spi-vt">マスタ</text><text x="128" y="33" class="sp-mt spi-vt">スレーブ</text>${head('sp-l1', 'M106 10l6 4-6 4', 'spi-k-a1')}${head('sp-lm', 'M106 23l6 4-6 4', 'spi-k-a2')}${head('sp-ls', 'M44 36l-6 4 6 4', 'spi-k-a2')}${head('sp-l2', 'M106 49l6 4-6 4', 'spi-k-a3')}<path ${draw('sp-l1', 'spi-k-e1')} d="M38 14H112"/><path ${draw('sp-lm', 'spi-k-e2')} d="M38 27H112"/><path ${draw('sp-ls', 'spi-k-e2')} d="M112 40H38"/><path ${draw('sp-l2', 'spi-k-e3')} d="M38 53H112"/><text x="75" y="11" class="sp-mt">SCK</text><text x="75" y="24" class="sp-mt">MOSI</text><text x="75" y="37" class="sp-mt">MISO</text><text x="75" y="50" class="sp-mt">CS</text></svg>`;
const CS = `<svg class="sp-mini" viewBox="0 0 150 66" aria-hidden="true"><rect x="6" y="8" width="30" height="50" class="sp-box"/><text x="21" y="33" class="sp-mt spi-vt">マスタ</text><path class="sp-l2" d="M36 16H60V38M36 24H100V38M36 32H136V38"/>${head('sp-l2', 'M57 33l3 5 3-5M97 33l3 5 3-5M133 33l3 5 3-5')}<rect x="46" y="38" width="28" height="18" class="sp-box sp-on spi-k-sel"/><rect x="86" y="38" width="28" height="18" class="sp-box"/><rect x="122" y="38" width="22" height="18" class="sp-box"/></svg>`;
const CHAIN = `<svg class="sp-mini" viewBox="0 0 150 66" aria-hidden="true"><rect x="6" y="18" width="26" height="24" class="sp-box"/><rect x="44" y="18" width="26" height="24" class="sp-box"/><rect x="80" y="18" width="26" height="24" class="sp-box"/><rect x="116" y="18" width="26" height="24" class="sp-box"/><text x="19" y="33" class="sp-mt spi-st">マスタ</text><path ${draw('sp-lm', 'spi-k-e1')} d="M19 18V8H129V18"/>${head('sp-lm', 'M126 13l3 5 3-5', 'spi-k-a1')}<path ${draw('sp-ls', 'spi-k-e3')} d="M116 30H106M80 30H70M44 30H32"/>${head('sp-ls', 'M110 27l-4 3 4 3M74 27l-4 3 4 3M36 27l-4 3 4 3', 'spi-k-a3')}<rect x="122" y="47" width="6" height="6" class="sp-fm spi-k-late"/><rect x="86" y="47" width="6" height="6" class="sp-fs spi-k-shift"/><rect x="50" y="47" width="6" height="6" class="sp-fs spi-k-shift"/></svg>`;
const LATE = `<svg class="sp-mini" viewBox="0 0 150 66" aria-hidden="true"><path class="sp-l1" d="M4 26H40V4H76V26H112V4H146"/><path ${draw('sp-ls')} d="M4 36H62L66 48H146"/><path class="sp-l0 sp-dash" d="M40 1V53M76 1V53"/><path ${draw('sp-l0', 'spi-k-e2')} d="M40 54V58M40 56H62M62 54V58"/><circle cx="76" cy="48" r="3" class="sp-fw spi-k-pop"/><text x="51" y="66" text-anchor="middle" class="sp-mt spi-k-fade spi-k-e2">遅れ</text></svg>`;

/** 押すと動く。anim は動きの 1 周の秒数 */
export const HOW: readonly HowStep[] = [
  {
    h: '4 本の線',
    fig: WIRES,
    anim: 4,
    p: 'クロックの SCK、データの MOSI と MISO、相手を選ぶ CS の 4 本でつなぎます。',
  },
  { h: 'CS で選ぶ', fig: CS, anim: 3.5, p: 'CS は機器ごとに 1 本あり、Low にした 1 台だけが応答します。' },
  {
    h: 'シフトレジスタの交換',
    fig: reg(
      Array.from({ length: 8 }, (_, k): [boolean, number] => [true, 8 - k]),
      Array.from({ length: 8 }, (_, k): [boolean, number] => [false, k + 1]),
    ),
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
    p: 'CPOL が待機中の SCK の向きを、CPHA が読むエッジを決めます。',
  },
  {
    h: 'ビットの順',
    fig: ORDER,
    anim: 4.5,
    p: '多くの機器は MSB から送り、このツールではマスタだけ LSB からに変えられます。',
  },
  {
    h: 'デイジーチェーン',
    fig: CHAIN,
    anim: 4.5,
    p: '押し出されたバイトが次の機器へ移り、全体が 1 本の長いシフトレジスタになります。',
  },
  { h: 'MISO の遅れ', fig: LATE, anim: 4.5, p: 'MISO の往復の遅れが半周期を超えるとマスタはビットを読み違えます。' },
];
