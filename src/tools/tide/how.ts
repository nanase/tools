/**
 * 「しくみ」のパネルの工程。図は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .td-how にある:
 * wa 海、eq 赤道の海面の手前の半分、ar 矢印の線、ah 矢じり、wh 写真の上の白い矢印、c1・c2 月の分・太陽の分、pt 港、tx 文字。
 * 地球と月は、引力の図（sky.ts）と同じく斜め上から見た写真。赤道の面の縦の縮みは sin 60° ≒ 0.866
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
/** 月の分・太陽の分のラベル */
const names = (x: number) =>
  `<text class="tx td-lm" x="${x}" y="33" text-anchor="middle">月</text><text class="tx td-ls" x="${x}" y="47" text-anchor="middle">太陽</text>`;

/** 写真の絵。中心 (x, y)・半径 r */
const pic = (f: string, x: number, y: number, r: number): string =>
  `<image href="${import.meta.env.BASE_URL}tide/${f}.webp" x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}"/>`;
/** 縁ほど明るい水の色。4 つの図で使うので、1 つ目の図にだけ置く */
const DEFS =
  '<defs><radialGradient id="td-wa"><stop offset=".62" stop-color="#1d5590"/><stop offset="1" stop-color="#58a9dc"/></radialGradient></defs>';
/** 写真の地球と、赤道の海面の手前の半分の線（半径 rx・ry）。c は線に足す class */
const globe = (rx: number, ry: number, c = ''): string =>
  `${pic('earth-tilt', 60, 42, 20)}<path class="eq${c}" d="M${60 - rx} 42A${rx} ${ry} 0 0 0 ${60 + rx} 42"/>`;
/** 膨らむ前の丸い海と地球 */
const EARTH = `<circle class="wa" cx="60" cy="42" r="24"/>${globe(24, 20.8)}`;
const MOON = pic('moon-tilt', 140, 42, 9);
/** 膨らんだ海と地球。move は丸い海から膨らむ動きを付ける */
const bulge = (move = false): string =>
  `<g${move ? ' class="td-k-bulge"' : ''}><ellipse class="wa" cx="60" cy="42" rx="28" ry="21.6"/></g>${globe(28, 17.8, move ? ' td-k-eq' : '')}`;
/** 自転する港と、自転の向きの矢印。港は赤道の面の円を回るので、縦を縮めた座標の中で回す */
const PORT = `<path class="ar wh" d="M54.2 37.6A8 6.4 0 1 0 53 30"/>${ah(53.4, 29.2, 51.6, 34, 'wh', 'wh')}<g transform="translate(0 42) scale(1 .866) translate(0 -42)"><ellipse class="pt td-k-spin" cx="80" cy="42" rx="3.5" ry="4"/></g>`;
/** 上下の矢印の根もとを、斜めから見た赤道の海面へ寄せる量 */
const DY = 3.2;

const FIG: readonly string[] = [
  /* 月の引力: 月に近い側ほど長い矢印（裏側 10・中心 20・月の側 30）。根もとの点で 3 か所に別々に働くことを示す。
     押すと 3 本が同時に伸び、月に近いものほど速く長く伸びる */
  `${DEFS}${EARTH}${MOON}${k('td-k-grow', ah(36, 42, 46, 42))}${k('td-k-grow', ah(60, 42, 80, 42))}${k('td-k-grow', ah(84, 42, 114, 42))}${[36, 60, 84].map((x) => `<circle class="ah" cx="${x}" cy="42" r="2.5"/>`).join('')}`,
  /* 中心との差: 1 の引力から中心の分（20）を引いた残り。月の側は月へ 10、裏側は月と反対へ 10、上下は内へ 5、中心は 0。
     押すと 1 の引力（すべて月へ）から縮み・向きを変え、中心の矢印は縮んで点になる */
  `${EARTH}${MOON}${ah(84, 42, 94, 42, 'td-k-ns', 'td-k-nh')}${k('td-k-far', ah(36, 42, 26, 42))}<g transform="translate(0 ${DY})">${k('td-k-top', ah(60, 18, 60, 23, 'td-k-vs', 'td-k-th'))}</g><g transform="translate(0 ${-DY})">${k('td-k-bot', ah(60, 66, 60, 61, 'td-k-vs', 'td-k-bh'))}</g>${k('td-k-ctr', ah(60, 42, 80, 42))}<circle class="ah" cx="60" cy="42" r="2.5"/>`,
  /* 2 つの膨らみ。海の量は変わらないので、横に膨らむ分だけ上下は低い（真上から見た形で、陸を除いた海の面積が半径 24 の丸とほぼ同じ 28×20.5）。押すと丸い海が月の側と反対側へ伸び、上下が縮む */
  `${bulge(true)}${MOON}`,
  /* 地球の自転: 陸の縁の 1 つの港が 2 つの膨らみの下を順に通る。押すと港が月の側から反時計回り（北極の上から見た向き）に 1 回転する */
  `${bulge()}${PORT}${MOON}`,
  /* 太陽の分: 膨らみ（長い半径 − 短い半径）は月 11・太陽 5.5 で約半分。並ぶと膨らみが重なり（大潮）、直角でずれる（小潮）。押すと小潮の月の分が大潮の向きから 90° 回る */
  `<ellipse class="c1" cx="50" cy="36" rx="32" ry="21"/><ellipse class="c2" cx="50" cy="36" rx="29.5" ry="24"/><ellipse class="c1 td-k-turn" cx="124" cy="36" rx="21" ry="32"/><ellipse class="c2" cx="124" cy="36" rx="29.5" ry="24"/>${names(50)}${names(124)}<text class="tx" x="50" y="81" text-anchor="middle">大潮</text><text class="tx" x="124" y="81" text-anchor="middle">小潮</text>`,
];
const svg = (i: number): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${FIG[i]}</svg>`;

export const STEPS: readonly HowStep[] = [
  { h: '月の引力', fig: svg(0), p: '月の引力は地球のうち月に近い場所ほど強く、遠い場所ほど弱く働きます。', anim: 4 },
  {
    h: '中心との差',
    fig: svg(1),
    p: '各地点の引力から中心の引力を引くと、残りの力（潮汐力）は月の側と反対側で逆向きになります。',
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
