/**
 * しくみの枠の工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .td-how にある:
 * se 海、ld 陸、mo 月、ar 矢印の線、ah 矢じり、c1・c2 月の分・太陽の分の輪郭、pt 港、tx 文字。
 * 押すと動く部品には td-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

/** (x0, y0) から (x1, y1) への矢印 */
function ah(x0: number, y0: number, x1: number, y1: number): string {
  const dx = x1 - x0,
    dy = y1 - y0,
    L = Math.hypot(dx, dy),
    ux = dx / L,
    uy = dy / L,
    h = 5,
    f = (v: number) => Math.round(v * 10) / 10;
  return (
    `<path class="ar" d="M${x0} ${y0}L${f(x1 - ux * h * 0.7)} ${f(y1 - uy * h * 0.7)}"/>` +
    `<path class="ah" d="M${x1} ${y1}L${f(x1 - ux * h - uy * h * 0.55)} ${f(y1 - uy * h + ux * h * 0.55)}L${f(x1 - ux * h + uy * h * 0.55)} ${f(y1 - uy * h - ux * h * 0.55)}Z"/>`
  );
}
/** 動く部品をまとめる */
const k = (c: string, body: string) => `<g class="${c}">${body}</g>`;
const earth = '<circle class="se" cx="60" cy="42" r="24"/>';
const moon = '<circle class="mo" cx="140" cy="42" r="9"/>';
const bulge = (c = '') =>
  `<ellipse class="se${c ? ` ${c}` : ''}" cx="60" cy="42" rx="36" ry="24"/><circle class="ld" cx="60" cy="42" r="20"/>`;
/** 月の分・太陽の分の札 */
const names = (x: number) =>
  `<text class="tx td-lm" x="${x}" y="33" text-anchor="middle">月</text><text class="tx td-ls" x="${x}" y="47" text-anchor="middle">太陽</text>`;

const FIG: readonly string[] = [
  /* 月の引力: 月に近い側ほど長い矢印。押すと 3 本が同時に伸び、月に近いものほど速く長く伸びる */
  `${earth}${moon}${k('td-k-grow', ah(36, 42, 50, 42))}${k('td-k-grow', ah(60, 42, 79, 42))}${k('td-k-grow', ah(84, 42, 114, 42))}`,
  /* 中心との差: 月の側は月へ、裏側は月と反対へ、横は内へ。押すと 1 の引力（すべて月へ）から中心の分を引いた向きへ変わる */
  `${earth}${moon}${k('td-k-near', ah(84, 42, 104, 42))}${k('td-k-far', ah(36, 42, 16, 42))}${k('td-k-top', ah(60, 18, 60, 26))}${k('td-k-bot', ah(60, 66, 60, 58))}<circle class="ah" cx="60" cy="42" r="2.5"/>`,
  /* 2 つの膨らみ。押すと丸い海が月の側と反対側へ伸びる */
  `${bulge('td-k-bulge')}${moon}`,
  /* 地球の自転: 陸の縁の港が 2 つの膨らみの下を通る。押すと港が反時計回り（北極の上から見た向き）に 1 回転する */
  `${bulge()}<path class="ar" d="M60 54A12 12 0 1 0 48 42"/>${ah(48, 39, 48, 46)}${k('td-k-spin', '<circle class="pt" cx="80" cy="42" r="3.5"/><circle class="pt" cx="40" cy="42" r="3.5"/>')}${moon}`,
  /* 太陽の分: 並ぶと膨らみが重なり（大潮）、直角でずれる（小潮）。押すと小潮の月の分が大潮の向きから 90° 回る */
  `<ellipse class="c1" cx="50" cy="36" rx="32" ry="21"/><ellipse class="c2" cx="50" cy="36" rx="28" ry="24"/><ellipse class="c1 td-k-turn" cx="124" cy="36" rx="21" ry="32"/><ellipse class="c2" cx="124" cy="36" rx="28" ry="24"/>${names(50)}${names(124)}<text class="tx" x="50" y="81" text-anchor="middle">大潮</text><text class="tx" x="124" y="81" text-anchor="middle">小潮</text>`,
];

const svg = (i: number): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${FIG[i]}</svg>`;

export const STEPS: readonly HowStep[] = [
  { h: '月の引力', fig: svg(0), p: '月の引力は地球の月に近い側ほど強く、遠い側ほど弱く働きます。', anim: 4 },
  {
    h: '中心との差',
    fig: svg(1),
    p: '各地点の引力から中心の引力を引くと、残りは月の側と裏側で逆向きになります。',
    anim: 4.5,
  },
  { h: '2 つの膨らみ', fig: svg(2), p: '海は潮汐力に引かれて月の側と反対側の 2 か所に膨らみます。', anim: 4 },
  {
    h: '地球の自転',
    fig: svg(3),
    p: '地球が 1 日に 1 回転する間に港は膨らみの下を 2 回通り、そのたびに満潮になります。',
    anim: 5,
  },
  {
    h: '太陽の分',
    fig: svg(4),
    p: '太陽の分は月の分の約半分で、月と並ぶと大潮、直角になると小潮になります。',
    anim: 4.5,
  },
];
