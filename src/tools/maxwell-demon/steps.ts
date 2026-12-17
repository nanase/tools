/**
 * 「きっかけ」と「しくみ」の枠の段。絵は viewBox 0 0 60 54 の SVG の中身で、線の class は style.css の .mxd-steps .how にある:
 * w 仕切り、dr 扉、ar 矢印、hd 悪魔、ht 熱、fa 速い分子、fb 遅い分子、c1・c0 記録のマス、bx 箱、tm 温度計、mxd-tx 文字。
 * 押すと動く部品には mxd-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
export interface Step {
  t: string;
  p: string;
  svg: string;
  /** 押すと動く図の 1 周の秒数（lib/ui/how.ts の HowStep の anim） */
  anim?: number;
}

const DEMON =
  '<path class="hd" d="M24 5.5l-1.5-3.5 3.6 2.3M36 5.5l1.5-3.5-3.6 2.3"/><circle class="hd" cx="30" cy="8.5" r="5"/>';
/** 温度計。k は動かすときの液柱と球の class */
const thermo = (x: number, h: number, cls: string, k = ['', '']) =>
  `<path class="tm" d="M${x - 3} 40V12a3 3 0 0 1 6 0V40"/><circle class="tm" cx="${x}" cy="44" r="5"/><circle class="${cls}${k[1]}" cx="${x}" cy="44" r="3"/><path class="${cls}${k[0]}" d="M${x - 1.4} 44V${44 - h}h2.8V44Z"/>`;
/** 記録のマス。k は i 番めのマスに足す class */
const cells = (bits: string, y: number, k: (i: number) => string = () => '') =>
  [...bits]
    .map((b, i) => `<rect class="${b === '1' ? 'c1' : 'c0'}${k(i)}" x="${4 + i * 9}" y="${y}" width="8" height="8"/>`)
    .join('');
const tx = (x: number, y: number, s: string) => `<text class="mxd-tx" x="${x}" y="${y}">${s}</text>`;

export const STEPS_WHY: Step[] = [
  {
    t: '思考実験（1867 年）',
    p: '悪魔は同じ温度の 2 部屋を仕切る扉で、速い分子だけを右へ、遅い分子だけを左へ通します。',
    anim: 4.5,
    svg: `<rect class="bx" x="3" y="16" width="54" height="34"/><path class="w" d="M30 16V27M30 39V50"/><path class="dr mxd-k-door" d="M30 27V39"/>${DEMON}<circle class="fb" cx="12" cy="24" r="2.6"/><circle class="fb mxd-k-tol" cx="20" cy="42" r="2.6"/><circle class="fa" cx="44" cy="22" r="2.6"/><circle class="fa mxd-k-tor" cx="48" cy="42" r="2.6"/>`,
  },
  {
    t: '仕事なしの温度差',
    p: '扉の開け閉めに仕事を使わないのに、右の部屋は熱く左の部屋は冷たくなっていきます。',
    anim: 4,
    svg: `${thermo(10, 6, 'fb', [' mxd-k-cool', ' mxd-k-tint'])}${thermo(50, 26, 'fa', [' mxd-k-heat', ' mxd-k-tint'])}<path class="w" d="M30 6V20M30 34V48"/><path class="dr" d="M30 20L23 15"/><path class="ar" d="M33 27H42M39 24l3 3-3 3"/><circle class="fa" cx="26" cy="27" r="2.6"/>`,
  },
  {
    t: 'エントロピーの減少',
    p: '仕事なしに温度差が大きくなるのは、熱力学第二法則が禁じるエントロピーの減少です。',
    anim: 4,
    svg: `${thermo(10, 6, 'fb')}${thermo(50, 26, 'fa')}<path class="ar" d="M40 22H20M23 19l-3 3 3 3"/><path class="ar mxd-k-rev" d="M20 38H40L37 35L40 38L37 41"/><path class="no mxd-k-ban" d="M22 32L38 44M38 32L22 44"/>`,
  },
  {
    t: '第二種永久機関',
    p: '悪魔が作った温度差で熱機関を回すと、周りの熱だけで仕事ができる第二種永久機関になります。',
    anim: 4,
    svg: '<path class="tm" d="M30 22V50"/><path class="tm mxd-k-spin" d="M30 20L39.19 29.19L30 29.19Q31.1 25.7 30 20M30 20L20.81 29.19L20.81 20Q24.3 21.1 30 20M30 20L20.81 10.81L30 10.81Q28.9 14.3 30 20M30 20L39.19 10.81L39.19 20Q35.7 18.9 30 20"/><circle class="fa" cx="30" cy="20" r="2.2"/><path class="ht mxd-k-rise mxd-k-early" d="M8 48c3-4-3-6 0-10M14 48c3-4-3-6 0-10"/><path class="ar mxd-k-hw" pathLength="1" d="M17 40L21.5 33"/><path class="ar mxd-k-hh" d="M17.35 33.88L21.5 33L22.38 37.15"/><path class="ar" d="M43.41 8.75A17.5 17.5 0 0 1 46.44 25.99"/><path class="ar" d="M48.82 23.84L46.44 25.99L44.75 23.27"/>',
  },
];

export const STEPS_HOW: Step[] = [
  {
    t: '測定',
    p: '悪魔は扉に来た分子の速さを測り、しきい値より速いか遅いかを判断します。',
    anim: 4,
    svg: `<path class="w" d="M30 16V26M30 40V52"/><path class="dr" d="M30 26V40"/><g class="mxd-k-come"><circle class="fa mxd-k-judge" cx="19" cy="33" r="3.2"/><path class="ar" d="M5 33H13M10 30l3 3-3 3"/></g>${DEMON}`,
  },
  {
    t: '記録',
    p: '判断のたびに通したか通さなかったかの 1 ビットを容量に限りのある記憶に書きます。',
    anim: 4.5,
    svg: `${cells('101101', 14)}${cells('0110', 28, (i) => ` mxd-k-wr mxd-k-w${i + 1}`)}<rect class="ce" x="40" y="28" width="8" height="8"/><rect class="ce" x="49" y="28" width="8" height="8"/>`,
  },
  {
    t: '記録の消去',
    p: '満杯の記憶を消すと、1 ビットごとに kT ln 2 以上の熱が周りへ出ます（ランダウアーの原理）。',
    anim: 4,
    svg: `${[...'110101'].map((b, i) => `<rect class="ce mxd-k-er${b}" x="${4 + i * 9}" y="6" width="8" height="8"/>`).join('')}<path class="ar mxd-k-down" d="M30 18V28M27 25l3 3 3-3"/><path class="ht mxd-k-rise mxd-k-late" d="M16 50c3-4-3-6 0-10M28 50c3-4-3-6 0-10M40 50c3-4-3-6 0-10"/>`,
  },
  {
    t: '悪魔の破綻',
    p: '消去で出る熱は周りのエントロピーを気体の減り分以上に増やすので、全体では減りません。',
    anim: 4.5,
    svg: `<path class="ax" d="M4 30H56"/><rect class="fb mxd-k-bar mxd-k-b1" x="8" y="30" width="10" height="9"/><rect class="fh mxd-k-bar mxd-k-b2" x="26" y="11" width="10" height="19"/><rect class="fs mxd-k-bar mxd-k-b3" x="44" y="20" width="10" height="10"/><path class="ar" d="M20 24h3M21.5 22v4"/><path class="ar" d="M38.5 22h3M38.5 26h3"/>${tx(13, 50, '気体')}${tx(31, 50, '熱')}${tx(49, 50, '全体')}`,
  },
];
