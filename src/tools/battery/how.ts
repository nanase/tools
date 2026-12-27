/**
 * 「しくみ」のパネルの工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .bd-how にある:
 * bd-e 電子、bd-i イオン、bd-n・bd-q 負極と正極、bd-w 導線、bd-tx 文字。
 * 押すと動く部品には bd-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { cellOf } from './cells';
import { curve, ROOM } from './run';

const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (cls: string, d: string): string => `<path class="${cls}" d="${d}"/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="bd-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const electron = (x: number, y: number): string =>
  `<circle class="bd-e" cx="${f(x)}" cy="${f(y)}" r="4"/>${path('bd-mk', `M${f(x - 2)} ${f(y)}h4`)}`;
const ion = (x: number, y: number, s: string): string =>
  `<circle class="bd-i" cx="${f(x)}" cy="${f(y)}" r="8"/>${text(x, y + 2.6, s, 'bd-in')}`;
const ball = (cls: string, x: number, y: number, s: string): string =>
  `<circle class="${cls}" cx="${x}" cy="${y}" r="17"/>${text(x, y + 3.4, s, 'bd-on')}`;

/* 1: 電子の受け渡し */
const trade =
  ball('bd-n', 32, 38, 'Zn') +
  ball('bd-q', 118, 38, 'MnO₂') +
  path('bd-ar', 'M56 38H92M87 34L92 38L87 42') +
  g('bd-k-over', electron(66, 28) + electron(78, 28)) +
  text(32, 72, '負極（酸化）') +
  text(118, 72, '正極（還元）');

/* 2・3 の電池。左が負極、右が正極 */
const cell =
  '<rect class="bd-l" x="34" y="42" width="82" height="36"/><rect class="bd-n" x="20" y="42" width="24" height="36" rx="2"/>' +
  '<rect class="bd-q" x="106" y="42" width="24" height="36" rx="2"/>';
const wire = path('bd-w', 'M32 42V16H64M86 16H118V42');
const bulb = `<circle class="bd-bulb" cx="75" cy="16" r="11"/>${path('bd-w', 'M64 16H70L72 11L75 21L78 11L80 16H86')}`;
const signs = text(32, 64, '−', 'bd-sg') + text(118, 64, '＋', 'bd-sg');
const outside =
  cell +
  wire +
  bulb +
  signs +
  g('bd-k-up', electron(32, 28)) +
  g('bd-k-right', electron(50, 16)) +
  g('bd-k-right', electron(104, 16)) +
  path('bd-x', 'M70 55L80 65M80 55L70 65');
const inside =
  cell +
  wire +
  bulb +
  signs +
  g('bd-k-left', ion(90, 54, 'OH⁻')) +
  g('bd-k-left', ion(66, 67, 'OH⁻')) +
  path('bd-ar', 'M96 72H82M86 69L82 72L86 75');

/* 4: 起電力と内部抵抗 */
const bars =
  '<rect class="bd-b" x="20" y="14" width="110" height="14"/>' +
  '<rect class="bd-b" x="20" y="46" width="82" height="14"/>' +
  g('bd-k-grow', '<rect class="bd-r" x="102" y="46" width="28" height="14"/>') +
  path('bd-gd', 'M130 10V66M102 42V66') +
  text(75, 39, '起電力（電流なし）') +
  text(61, 72, '端子の電圧') +
  text(116, 72, '内部抵抗');

/* 5: 放電曲線 */
const run = curve({ cell: cellOf('alk'), ohm: 3.3, temp: ROOM, charge: false }, 40);
const line = (k: 'v' | 'e'): string =>
  run.map((p, i) => `${i ? 'L' : 'M'}${f(26 + p.d * 112)} ${f(66 - p[k] * 33)}`).join('');
const falling =
  path('bd-w', 'M26 10V66H140') +
  path('bd-gd', line('e')) +
  g('bd-k-wipe', path('bd-cv', line('v'))) +
  text(14, 16, '電圧') +
  text(83, 79, '使った量 →') +
  text(112, 17, '起電力');

/* 6: 充電 */
const layers = (x: number, cls: string): string => [18, 34, 50, 66].map((y) => path(cls, `M${x} ${y}h34`)).join('');
const charging =
  layers(12, 'bd-gr') +
  layers(104, 'bd-ox') +
  [
    [29, 26],
    [29, 42],
    [29, 58],
  ]
    .map(([x, y]) => g('bd-k-back', ion(x, y, 'Li⁺')))
    .join('') +
  path('bd-ar', 'M92 42H58M63 38L58 42L63 46') +
  text(29, 80, '黒鉛（負極）') +
  text(121, 80, '正極');

export const STEPS: readonly HowStep[] = [
  {
    h: '電子の受け渡し',
    fig: svg(trade),
    p: '負極の物質が電子を手放し、正極の物質が受け取ります。',
    sub: '手放す反応が酸化、受け取る反応が還元です。',
    anim: 4,
  },
  {
    h: '電子は外を回る',
    fig: svg(outside),
    p: '電子は電解質の中を通れず、導線を回って電球を光らせます。',
    sub: '電流の向きは、電子の動く向きと逆に決められています。',
    anim: 4,
  },
  {
    h: 'イオンは中を動く',
    fig: svg(inside),
    p: '電解質をイオンが動き、両極に生まれる電荷の偏りを打ち消します。',
    sub: 'イオンが止まると、電子の流れも止まります。',
    anim: 4,
  },
  {
    h: '起電力と内部抵抗',
    fig: svg(bars),
    p: '電流を流すと、内部抵抗のぶんだけ端子の電圧が下がります。',
    sub: '寒いとイオンが動きにくく、内部抵抗が増えます。',
    anim: 4,
  },
  {
    h: '電圧の下がり方',
    fig: svg(falling),
    p: '使ううちに起電力が下がって内部抵抗が増え、電圧は少しずつ下がります。',
    sub: '取り出せる電気の量を容量といいます。',
    anim: 5,
  },
  {
    h: '充電',
    fig: svg(charging),
    p: '電流を逆向きに流すと、リチウムイオンが正極から黒鉛の層の間へ戻ります。',
    sub: '乾電池は極の物質が元の形に戻らず、充電できません。',
    anim: 4,
  },
];
