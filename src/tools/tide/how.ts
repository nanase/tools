/**
 * しくみの枠の工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .td-how にある:
 * se 海、ld 陸、mo 月、ar 矢印の線、ah 矢じり、c1・c2 月の分・太陽の分の輪郭、pt 港、tx 文字。
 * 押すと動く部品には td-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

/** (x0, y0) から (x1, y1) への矢印。cs・ch は線と矢じりに足す class（長さを変える動きで、矢じりを伸ばさずに動かすため） */
function ah(x0: number, y0: number, x1: number, y1: number, cs = '', ch = ''): string {
  const dx = x1 - x0,
    dy = y1 - y0,
    L = Math.hypot(dx, dy),
    ux = dx / L,
    uy = dy / L,
    h = 5,
    f = (v: number) => Math.round(v * 10) / 10;
  return (
    `<path class="ar${cs ? ` ${cs}` : ''}" d="M${x0} ${y0}L${f(x1 - ux * h * 0.7)} ${f(y1 - uy * h * 0.7)}"/>` +
    `<path class="ah${ch ? ` ${ch}` : ''}" d="M${x1} ${y1}L${f(x1 - ux * h - uy * h * 0.55)} ${f(y1 - uy * h + ux * h * 0.55)}L${f(x1 - ux * h + uy * h * 0.55)} ${f(y1 - uy * h - ux * h * 0.55)}Z"/>`
  );
}
/** 動く部品をまとめる */
const k = (c: string, body: string) => `<g class="${c}">${body}</g>`;
const earth = '<circle class="se" cx="60" cy="42" r="24"/>';
const moon = '<circle class="mo" cx="140" cy="42" r="9"/>';
const bulge = (c = '') =>
  `<ellipse class="se${c ? ` ${c}` : ''}" cx="60" cy="42" rx="28" ry="20.5"/><circle class="ld" cx="60" cy="42" r="20"/>`;
/** 月の分・太陽の分の札 */
const names = (x: number) =>
  `<text class="tx td-lm" x="${x}" y="33" text-anchor="middle">月</text><text class="tx td-ls" x="${x}" y="47" text-anchor="middle">太陽</text>`;

const FIG: readonly string[] = [
  /* 月の引力: 月に近い側ほど長い矢印（裏側 10・中心 20・月の側 30）。根もとの点で 3 か所に別々に働くことを示す。
     押すと 3 本が同時に伸び、月に近いものほど速く長く伸びる */
  `${earth}${moon}${k('td-k-grow', ah(36, 42, 46, 42))}${k('td-k-grow', ah(60, 42, 80, 42))}${k('td-k-grow', ah(84, 42, 114, 42))}${[36, 60, 84].map((x) => `<circle class="ah" cx="${x}" cy="42" r="2.5"/>`).join('')}`,
  /* 中心との差: 1 の引力から中心の分（20）を引いた残り。月の側は月へ 10、裏側は月と反対へ 10、上下は内へ 5、中心は 0。
     押すと 1 の引力（すべて月へ）から縮み・向きを変え、中心の矢印は縮んで点になる */
  `${earth}${moon}${ah(84, 42, 94, 42, 'td-k-ns', 'td-k-nh')}${k('td-k-far', ah(36, 42, 26, 42))}${k('td-k-top', ah(60, 18, 60, 23, 'td-k-vs', 'td-k-th'))}${k('td-k-bot', ah(60, 66, 60, 61, 'td-k-vs', 'td-k-bh'))}${k('td-k-ctr', ah(60, 42, 80, 42))}<circle class="ah" cx="60" cy="42" r="2.5"/>`,
  /* 2 つの膨らみ。海の量は変わらないので、横に膨らむ分だけ上下は低い（陸を除いた海の面積が半径 24 の丸とほぼ同じ 28×20.5）。押すと丸い海が月の側と反対側へ伸び、上下が縮む */
  `${bulge('td-k-bulge')}${moon}`,
  /* 地球の自転: 陸の縁の 1 つの港が 2 つの膨らみの下を順に通る。押すと港が月の側から反時計回り（北極の上から見た向き）に 1 回転する */
  `${bulge()}<path class="ar" d="M60 54A12 12 0 1 0 48 42"/>${ah(48, 39, 48, 46)}<circle class="pt td-k-spin" cx="80" cy="42" r="3.5"/>${moon}`,
  /* 太陽の分: 膨らみ（長い半径 − 短い半径）は月 11・太陽 5.5 で約半分。並ぶと膨らみが重なり（大潮）、直角でずれる（小潮）。押すと小潮の月の分が大潮の向きから 90° 回る */
  `<ellipse class="c1" cx="50" cy="36" rx="32" ry="21"/><ellipse class="c2" cx="50" cy="36" rx="29.5" ry="24"/><ellipse class="c1 td-k-turn" cx="124" cy="36" rx="21" ry="32"/><ellipse class="c2" cx="124" cy="36" rx="29.5" ry="24"/>${names(50)}${names(124)}<text class="tx" x="50" y="81" text-anchor="middle">大潮</text><text class="tx" x="124" y="81" text-anchor="middle">小潮</text>`,
];

const svg = (i: number): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${FIG[i]}</svg>`;

export const STEPS: readonly HowStep[] = [
  { h: '月の引力', fig: svg(0), p: '月の引力は地球のうち月に近い所ほど強く、遠い所ほど弱く働きます。', anim: 4 },
  {
    h: '中心との差',
    fig: svg(1),
    p: '各地点の引力から中心の引力を引くと、残りの力（潮汐力）は月の側と裏側で逆向きになります。',
    anim: 4.5,
  },
  { h: '2 つの膨らみ', fig: svg(2), p: '海は潮汐力によって月の側と反対側の 2 か所に膨らみます。', anim: 4 },
  {
    h: '地球の自転',
    fig: svg(3),
    p: '地球が 1 日に 1 回転する間に港は膨らみの下を 2 回通り、そのたびに満潮になります。',
    anim: 5,
  },
  {
    h: '太陽の分',
    fig: svg(4),
    p: '太陽による潮汐力は月の約半分で、太陽と月が一直線に並ぶと大潮、直角になると小潮になります。',
    anim: 4.5,
  },
];
