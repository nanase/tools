/**
 * 「しくみ」の工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .fet-how にある:
 * fet-he 電子、fet-hh 正孔、fet-hi 動けないイオン、fet-hz 空乏層、fet-hl 線、fet-hg 目盛りの線、fet-ht 文字。
 * 押すと動く部品には fet-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { drain, ids, KIND, over } from './mos';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="fet-ht${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const rect = (cls: string, x: number, y: number, w: number, h: number): string =>
  `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const minusAt = (x: number, y: number): string => `M${f(x - 1.9)} ${f(y)}h3.8`;
const plusAt = (x: number, y: number): string => `${minusAt(x, y)}M${f(x)} ${f(y - 1.9)}v3.8`;
const electrons = (ps: readonly XY[]): string =>
  ps
    .map(([x, y]) => `<circle class="fet-he" cx="${f(x)}" cy="${f(y)}" r="3.8"/>${path('fet-hm', minusAt(x, y))}`)
    .join('');
const holes = (ps: readonly XY[]): string =>
  ps
    .map(([x, y]) => `<circle class="fet-hh" cx="${f(x)}" cy="${f(y)}" r="3.4"/>${path('fet-hm fet-hp', plusAt(x, y))}`)
    .join('');
/** p 型の空乏層に残る動けないイオン */
const ions = (ps: readonly XY[]): string =>
  ps
    .map(
      ([x, y]) =>
        `<rect class="fet-hi" x="${f(x - 3)}" y="${f(y - 3)}" width="6" height="6" rx="1.3"/>${path('fet-hm', minusAt(x, y))}`,
    )
    .join('');

/* n チャネルの断面。p 型の基板 8〜142、ソース 14〜48、ドレイン 102〜136。半導体の表面は y = 34 */
const TOP = 34,
  L = 48,
  R = 102,
  MID = (L + R) / 2;
const body = rect('fet-hw', 8, TOP, 134, 46);
const wells = rect('fet-hn', 14, TOP, L - 14, 17) + rect('fet-hn', R, TOP, 34, 17);
/** ソースとドレインの電極、ゲートの電極、酸化膜 */
const poles =
  rect('fet-hq', 17, TOP - 4, 24, 4) +
  rect('fet-hq', 109, TOP - 4, 24, 4) +
  rect('fet-hq', L, 17, R - L, 13) +
  rect('fet-ho', L - 3, 30, R - L + 6, 4);
const names = text(28, 25, 'ソース') + text(MID, 12, 'ゲート') + text(122, 25, 'ドレイン');
const charge = (n: number): string =>
  path('fet-hx', Array.from({ length: n }, (_, k) => plusAt(L + ((k + 0.5) * (R - L)) / n, 23.5)).join(''));
const SIDES: readonly XY[] = [
  [22, 43],
  [38, 43],
  [112, 43],
  [128, 43],
];

/* 1: 端子と層。ゲートは酸化膜で絶縁されている */
const layers =
  body +
  wells +
  poles +
  electrons(SIDES) +
  holes([
    [20, 68],
    [44, 62],
    [106, 62],
    [130, 68],
  ]) +
  path('fet-hl', `M${MID} 33V43`) +
  text(MID, 53, '酸化膜') +
  text(MID, 74, 'p 型') +
  names;

/* 2: ゲートに電圧。正孔が離れて空乏層ができ、電子が集まってチャネルになる */
const channel =
  body +
  g('fet-k-down', rect('fet-hz', L, TOP, R - L, 24)) +
  wells +
  poles +
  g('fet-k-show', ions([57, 75, 93].map((x): XY => [x, 50]))) +
  electrons(SIDES) +
  g('fet-k-left', electrons([53, 64].map((x): XY => [x, 39]))) +
  g('fet-k-mid', electrons([[MID, 39]])) +
  g('fet-k-right', electrons([86, 97].map((x): XY => [x, 39]))) +
  g('fet-k-push', holes([30, 52, 75, 98, 120].map((x): XY => [x, 69]))) +
  g('fet-k-plus', charge(5)) +
  names;

/* 3: ドレインの電圧が高いとき。チャネルがドレインの手前で途切れる */
const pinch =
  body +
  path('fet-hz', `M${L} ${TOP}V52C66 56 84 61 ${R} 68H142V${TOP}Z`) +
  wells +
  poles +
  g('fet-k-cut', path('fet-hc', `M${L} ${TOP}H${R}V43H${L}Z`)) +
  path('fet-hc', `M${L} ${TOP}H88L${L} 43Z`) +
  electrons(SIDES) +
  g(
    'fet-k-flow',
    electrons([
      [55, 39],
      [66, 38.5],
      [78, 38],
      [95, 40],
    ]),
  ) +
  path('fet-hl', 'M91 45V58') +
  text(91, 69, 'ピンチオフ') +
  charge(5) +
  names;

/* 4: ドレイン・ソース間電圧とドレイン電流。曲線と境目は、ページの n チャネルと同じ計算 */
const AX = { x: 12, y: 62, w: 130, h: 37, v: 4, i: 0.17 };
const at = (v: number, i: number): XY => [AX.x + (v / AX.v) * AX.w, AX.y - (i / AX.i) * AX.h];
const curve = (vgs: number): XY[] =>
  Array.from({ length: 81 }, (_, k) => (k / 80) * AX.v).map((v) => at(v, drain(KIND.n, vgs, v)));
/** 線形領域と飽和領域の境目。直列の抵抗を除いた電圧が、しきい値を超えた分と等しくなる所 */
const edge = Array.from({ length: 41 }, (_, k) => 2 + k * 0.026).map((vgs): XY => {
  const q = over(KIND.n, vgs),
    i = ids(KIND.n, vgs, q);
  return at(q + i * KIND.n.r, i);
});
const regions =
  path('fet-hb', `${line(edge)}L${AX.x} ${f(edge[edge.length - 1][1])}V${AX.y}Z`) +
  path('fet-hg', line(edge)) +
  path('fet-hl', `M${AX.x} 13V${AX.y}H144`) +
  path('fet-ha2', line(curve(2.7))) +
  path('fet-ha fet-k-draw', line(curve(3)), ' pathLength="1"') +
  text(41, 8, 'ドレイン電流', 'fet-ta') +
  text(33, 21, '線形領域') +
  text(104, 21, '飽和領域') +
  text(106, at(4, drain(KIND.n, 3, 4))[1] + 10.5, 'ゲート電圧 3 V') +
  text(128, at(4, drain(KIND.n, 2.7, 4))[1] + 10.5, '2.7 V') +
  text(79, 79, 'ドレイン・ソース間の電圧');

/* 5: 切り替えのときだけ流れるゲート電流 */
const T0 = 46,
  ON = 60,
  OFF = 104,
  TAU = 5;
const times = Array.from({ length: 99 }, (_, k) => T0 + k);
const rise = (x: number): number =>
  x < ON ? 0 : x < OFF ? 1 - Math.exp((ON - x) / TAU) : (1 - Math.exp((ON - OFF) / TAU)) * Math.exp((OFF - x) / TAU);
const rush = (x: number): number => (x < ON ? 0 : x < OFF ? Math.exp((ON - x) / TAU) : -Math.exp((OFF - x) / TAU));
const gate =
  path('fet-hg', `M${ON} 8V76M${OFF} 8V76M${T0} 34H144M${T0} 62H144`) +
  path('fet-hc2 fet-k-draw', line(times.map((x): XY => [x, 34 - 22 * rise(x)])), ' pathLength="1"') +
  path('fet-ha fet-k-draw', line(times.map((x): XY => [x, 62 - 13 * rush(x)])), ' pathLength="1"') +
  text(22, 20, 'ゲート', 'fet-tb') +
  text(22, 31, '電圧', 'fet-tb') +
  text(22, 59, 'ゲート', 'fet-ta') +
  text(22, 70, '電流', 'fet-ta');

/** 縦に置いた FET の図記号。ゲートの端が (x, y)、上と下の端は x + 18 の ±15 */
const mark = (x: number, y: number, p: boolean): string => {
  const a = p ? -1 : 1;
  return (
    path(
      'fet-hl',
      `M${x} ${y}H${x + 7}M${x + 7} ${y - 8}V${y + 8}M${x + 11} ${y - 9.5}V${y - 4.5}M${x + 11} ${y - 2.5}V${y + 2.5}M${x + 11} ${y + 4.5}V${y + 9.5}M${x + 11} ${y - 7}H${x + 18}V${y - 15}M${x + 11} ${y + 7}H${x + 18}V${y + 15}M${x + 11} ${y}H${x + 18}V${y + 7 * a}`,
    ) +
    path(
      'fet-hs',
      p
        ? `M${x + 17.5} ${y}L${x + 12.5} ${y - 2.8}V${y + 2.8}Z`
        : `M${x + 11.5} ${y}L${x + 16.5} ${y - 2.8}V${y + 2.8}Z`,
    )
  );
};
/* 6: CMOS。入力によって、電源側か 0 V 側の片方だけがオンになる */
const pair = (x: number, high: boolean): string =>
  path(
    'fet-hl',
    `M${x + 10} 4H${x + 42}M${x + 26} 4V6M${x + 26} 66V68M${x + 18} 68H${x + 34}M${x + 22} 71H${x + 30}M${x + 8} 21V51M${x} 36H${x + 8}M${x + 26} 36H${x + 42}`,
  ) +
  mark(x + 8, 21, true) +
  mark(x + 8, 51, false) +
  g(
    'fet-k-show',
    path(
      'fet-ha',
      high
        ? `M${x + 44} 36H${x + 30}V64M${x + 26.6} 60.6L${x + 30} 64L${x + 33.4} 60.6`
        : `M${x + 30} 7V36H${x + 44}M${x + 40.6} 32.6L${x + 44} 36L${x + 40.6} 39.4`,
    ),
  ) +
  text(x + 26, 82, high ? '入力が高い' : '入力が低い');
const cmos = path('fet-hg', 'M75 4V78') + pair(12, false) + pair(84, true);

/* 7: PWM。オンの時間の割合と、平均の電圧 */
const pulse = (y: number, duty: number): string => {
  const w = 33,
    top = y - 20;
  return (
    path('fet-hg', `M8 ${y}H142`) +
    path(
      'fet-hc2 fet-k-draw',
      `M8 ${y}${Array.from({ length: 4 }, () => `V${top}h${f(w * duty)}V${y}h${f(w * (1 - duty))}`).join('')}`,
      ' pathLength="1"',
    ) +
    path('fet-ha fet-hd', `M8 ${f(y - 20 * duty)}H142`)
  );
};
const pwm = text(75, 11, 'デューティ比 25 %') + pulse(36, 0.25) + text(75, 52, 'デューティ比 75 %') + pulse(77, 0.75);

export const HOW: readonly HowStep[] = [
  {
    h: '端子と層',
    fig: svg(layers),
    p: 'n チャネルの MOSFET は、p 型の半導体に n 型のソースとドレインを作った構造です。ゲートは、薄い酸化膜で半導体から絶縁されています。',
  },
  {
    h: 'チャネルの形成',
    fig: svg(channel),
    p: 'ゲートに正の電圧をかけると、半導体の表面から正孔が離れ、代わりに電子が集まります。ゲート電圧がしきい値電圧を超えると、集まった電子の層がソースとドレインをつなぐ電流の経路（チャネル）になります。',
    anim: 5,
  },
  {
    h: 'ピンチオフ',
    fig: svg(pinch),
    p: 'ドレインの電圧を上げると、ドレインに近い側でチャネルの電子が減り、やがてチャネルが途切れます。途切れた部分でも、電子は電界に引かれてドレインまで進むので、電流は流れ続けます。',
    anim: 4,
  },
  {
    h: '線形領域と飽和領域',
    fig: svg(regions),
    p: 'ドレイン・ソース間の電圧が低い線形領域では、電圧を上げるとドレイン電流が増えます。電圧を上げてピンチオフが起きると飽和領域に入り、さらに電圧を上げてもドレイン電流はほとんど増えません。',
    anim: 4,
  },
  {
    h: 'ゲートの電荷',
    fig: svg(gate),
    p: 'ゲートは絶縁されているので、ゲート電圧が一定なら、電流はほとんど流れません。ゲート電圧を切り替えるときだけ、コンデンサの充電や放電と同じように電流が流れます。',
    anim: 4,
  },
  {
    h: 'CMOS',
    fig: svg(cmos),
    p: 'CMOS インバータは、n チャネルと p チャネルの MOSFET を組み合わせた回路です。入力の電圧が低いときは p チャネルだけがオンになり、出力の電圧が高くなります。入力の電圧が高いときは n チャネルだけがオンになり、出力の電圧が低くなります。',
    anim: 4,
  },
  {
    h: 'PWM',
    fig: svg(pwm),
    p: 'PWM では、FET のオンとオフを高速で切り替えて、モータにかかる平均の電圧を調整します。オンの時間の割合（デューティ比）を大きくすると、平均の電圧が高くなり、モータが速く回ります。',
    anim: 4,
  },
];
