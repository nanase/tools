/**
 * 「しくみ」の工程。絵は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .pwr-how にある:
 * pwr-u 電圧、pwr-f 電流、pwr-h 損失、pwr-ax 電線と軸、pwr-tx 文字。
 * 押すと動く部品には pwr-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { type Cond, solve } from './grid';

const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (cls: string, d: string): string => `<path class="${cls}" d="${d}"/>`;
const rect = (cls: string, x: number, y: number, w: number, h: number): string =>
  `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="pwr-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;

/* 1: 面積（電力）が同じ 2 つの長方形。縦が電圧、横が電流 */
const power =
  path('pwr-ax', 'M16 8V68H68M86 8V68H138') +
  rect('pwr-p', 16, 54, 44, 14) +
  g('pwr-k-rise', rect('pwr-p', 86, 12, 11, 56)) +
  text(38, 64.5, '電力', 'pwr-on') +
  text(36, 14, '電圧') +
  text(118, 45, '同じ電力') +
  text(42, 79, '電流') +
  text(112, 79, '電流');

/* 2: 電流と損失のます目 */
const tile = (x: number, y: number): string => rect('pwr-h', x, y, 17, 17);
const heat =
  path('pwr-ax', 'M14 62H64M86 62H136') +
  tile(30.5, 41) +
  tile(92, 41) +
  g('pwr-k-in', tile(111, 41) + tile(92, 22) + tile(111, 22)) +
  text(39, 77, '電流 1') +
  text(110, 77, '電流 2') +
  text(39, 14, '損失 1') +
  text(110, 14, '損失 4');

/* 3: 道のりに沿った電圧 */
const steps =
  path('pwr-ax', 'M10 70H142') +
  g('pwr-k-wipe', path('pwr-u', 'M12 58H42V20L108 24V58H138')) +
  path('pwr-gd', 'M42 62V74M108 62V74') +
  text(26, 52, '風車') +
  text(75, 14, '高い電圧で送る') +
  text(124, 52, '家') +
  text(42, 82, '上げる') +
  text(108, 82, '下げる');

/* 4: 家へ近づくほど下がる電圧 */
const drop =
  path('pwr-ax', 'M20 8V68H138') +
  path('pwr-gd', 'M20 18H134') +
  g('pwr-k-wipe', path('pwr-u', 'M20 18L134 26') + path('pwr-u pwr-bad', 'M20 18L134 54')) +
  text(74, 14, '送り出した電圧') +
  text(112, 36, '電流 小') +
  text(76, 50, '電流 大') +
  text(26, 80, '風車') +
  text(130, 80, '家');

/* 5: 電線の間にたまる電気。＋と−が入れ替わる */
const XS = [30, 60, 90, 120];
const sign = (x: number, y: number, s: string): string => text(x, y + 3.6, s, 'pwr-sg');
const charge =
  path('pwr-ax', 'M8 22H142M8 62H142') +
  XS.map((x) => path('pwr-gd', `M${x} 32V52`)).join('') +
  g('pwr-k-swap', XS.map((x) => sign(x, 14, '＋') + sign(x, 70, '−')).join('')) +
  path('pwr-f', 'M10 34H24M20 30.5L24 34L20 37.5') +
  path('pwr-f', 'M24 50H10M14 46.5L10 50L14 53.5') +
  text(76, 45, '電線の間', 'pwr-bg');

/* 6: 100 km の電線で、電圧を変えたときの損失 */
const c: Cond = { vg: 100, vs: 0, p: 2000, km: 100, ohm: 0.5 };
const curve = (ac: boolean): string =>
  Array.from({ length: 31 }, (_, i) => {
    const vs = 1600 + (6600 - 1600) * (i / 30),
      { lost } = solve({ ...c, vs }, true, ac);
    return `${i ? 'L' : 'M'}${f(20 + (i / 30) * 114)} ${f(68 - (lost / 0.09) * 54)}`;
  }).join('');
const best =
  path('pwr-ax', 'M20 8V68H138') +
  g('pwr-k-wipe', path('pwr-ac', curve(true)) + path('pwr-dc', curve(false))) +
  text(114, 43, '交流') +
  text(34, 65, '直流') +
  text(36, 14, '損失') +
  text(108, 80, '送る電圧 →');

export const STEPS: readonly HowStep[] = [
  {
    h: '電圧と電流',
    fig: svg(power),
    p: '同じ電力を送るなら電圧を上げた分だけ電流が減ります。',
    sub: '電力は電圧と電流の積で決まります。',
    anim: 4,
  },
  {
    h: '電線の損失',
    fig: svg(heat),
    p: '電線を温めて失われる電力は電流の 2 乗に比例します。',
    sub: '電流が半分になると損失は 4 分の 1 です。',
    anim: 4,
  },
  {
    h: '電圧を変える装置',
    fig: svg(steps),
    p: '風車のそばで電圧を上げて送り、家のそばで 100 V へ下げます。',
    sub: '交流では変圧器、直流では変換器を使います。',
    anim: 4.5,
  },
  {
    h: '途中で下がる電圧',
    fig: svg(drop),
    p: '電線に抵抗があるので家へ近づくほど電圧が下がります。',
    sub: '下がりすぎると必要な電力を送れません。',
    anim: 4,
  },
  {
    h: '充電電流',
    fig: svg(charge),
    p: '交流では電圧の向きが変わるたびに、2 本の電線の間に電気がたまったり抜けたりします。',
    sub: 'この充電電流は電線が長く電圧が高いほど増えます。',
    anim: 4,
  },
  {
    h: '長い電線の損失',
    fig: svg(best),
    p: '長い交流の電線では電圧を上げすぎると充電電流で損失が増えます。',
    sub: '図は途中に設備を置かない場合です。実際は設備で充電電流を打ち消します。',
    anim: 4.5,
  },
];
