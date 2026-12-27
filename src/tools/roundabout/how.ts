/**
 * 「しくみ」の工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .rab-how にある:
 * rab-rd 車道、rab-is 島、rab-mk 路面の白線、rab-c1・rab-c2 車、rab-cx 止まった車、rab-ar 進む向き、
 * rab-ax・rab-cv・rab-ov グラフの軸・曲線・列が延びる側、rab-pt 点、rab-mn 歩行者、rab-tx 文字。
 * 押すと動く部品には rab-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (p: readonly XY[]): string => `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
const text = (x: number, y: number, s: string, anchor = 'middle'): string =>
  `<text class="rab-tx" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;

/* 小さなラウンドアバウト。中心 C、車線の中心の半径 R */
const C: XY = [80, 43],
  R = 25.5,
  OUTER = 32,
  ISLAND = 19;
const polar = (deg: number, r = R): XY => [
  C[0] + r * Math.cos((deg * Math.PI) / 180),
  C[1] + r * Math.sin((deg * Math.PI) / 180),
];
/** 車。向き deg は画面の時計回りで、0 が右 */
const car = (cls: string, [x, y]: XY, deg: number): string =>
  `<rect class="${cls}" x="-6" y="-2.8" width="12" height="5.6" rx="1.8" transform="translate(${f(x)} ${f(y)}) rotate(${f(deg)})"/>`;
/** 環道の上の車。時計回りに走る */
const ringCar = (cls: string, deg: number): string => car(cls, polar(deg), deg + 90);

/** 4 本の道と環道。上下の道は図の端で切れる */
function ground(): string {
  const w = 9.5,
    arms = `M0 ${C[1] - w}H160V${C[1] + w}H0ZM${C[0] - w} 0H${C[0] + w}V86H${C[0] - w}Z`;
  return (
    path('rab-rd', arms) +
    `<circle class="rab-rd" cx="${C[0]}" cy="${C[1]}" r="${OUTER}"/><circle class="rab-is" cx="${C[0]}" cy="${C[1]}" r="${ISLAND}"/>` +
    path('rab-mk', `M80 76V86M112 43H160M0 43H48`)
  );
}
/** 下の入口の、ゆずれの線 */
const GIVE_WAY = path('rab-mk rab-gw', 'M71 74.4H79');

/* 1: 下の入口の車は、環道の車が前を通り過ぎてから入る */
function priority(): string {
  return `${ground()}${GIVE_WAY}<g class="rab-k-ring">${ringCar('rab-c1', 178)}</g><g class="rab-k-in">${ringCar('rab-c2', 118)}</g>`;
}

/* 2: 環道の交通量と、入れる台数の曲線。点は着く車の台数で、入ろうとする台数が曲線を超えると、列が延びる */
function capacity(): string {
  const X0 = 26,
    Y0 = 72,
    curve: XY[] = Array.from({ length: 21 }, (_, i) => {
      const q = i / 20;
      return [X0 + q * 122, Y0 - 58 * Math.max(0, 1 - 0.7 * q) * Math.exp(-0.75 * q)];
    }),
    [ex] = curve[curve.length - 1];
  return (
    path('rab-ov', `${line(curve)}L${f(ex)} 12L${X0} 12Z`) +
    path('rab-cv', line(curve)) +
    path('rab-ax', `M${X0} 10V${Y0}H152`) +
    text(89, 82.5, '環道の車の数') +
    `<text class="rab-tx" x="17" y="41" text-anchor="middle" transform="rotate(-90 17 41)">台数</text>` +
    text(59, 60, '入れる台数') +
    `<g class="rab-k-over">${text(118, 27, '列が延びる')}</g>` +
    `<g class="rab-k-dot"><circle class="rab-pt" cx="112" cy="43" r="4"/>${text(118, 46.4, '到着する車', 'start')}</g>`
  );
}

/* 3: 先頭の車が止まると、後ろの車が順に詰まり、右下の出口の前までふさがる */
function blocked(): string {
  const at = [205, 171, 137, 103, 69, 35];
  return (
    ground() +
    path('rab-ar', 'M97.5 60.5Q88 68 87 80') +
    path('rab-ar', 'M84 76.5L86.8 81L90.6 77.4') +
    at.map((a, i) => `<g class="rab-k-q${i}">${ringCar(i ? (i > 4 ? 'rab-c2' : 'rab-c1') : 'rab-cx', a)}</g>`).join('')
  );
}

/* 4: 歩行者は、分離島をはさんで車線を 1 つずつ渡る。左側通行なので、上の車線の車が右へ、下の車線の車が左へ進む */
function crossing(): string {
  const stripes = [0, 1, 2, 3].flatMap((i) => [15 + i * 5.6, 50 + i * 5.6]).map((y) => `M66 ${f(y)}H88`);
  return (
    path('rab-rd', 'M0 12H160V74H0Z') +
    path('rab-is', 'M30 43Q34 37.5 44 37.5H122Q130 37.5 134 43Q130 48.5 122 48.5H44Q34 48.5 30 43Z') +
    path('rab-rd', 'M66 37H88V49H66Z') +
    path('rab-pv', 'M66 37.5H88V48.5H66Z') +
    path('rab-mk rab-zb', stripes.join('')) +
    `<g class="rab-k-c1">${car('rab-c1', [34, 61.5], 180)}</g><g class="rab-k-c2">${car('rab-c1', [46, 24.5], 0)}</g>` +
    text(132, 63, '分離島') +
    path('rab-ax', 'M124 54L118 46') +
    '<g class="rab-k-walk"><circle class="rab-mn" cx="77" cy="6" r="3.6"/></g>'
  );
}

const svg = (body: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '環道の優先',
    fig: svg(priority()),
    p: '環道の車が優先なので、入る車は環道の車が途切れるまで入口で待ちます。',
    anim: 4,
  },
  {
    h: '列が延びる理由',
    fig: svg(capacity()),
    p: '環道の車が増えると入口から入れる台数が減り、それより多くの車が到着すると列が延びます。',
    anim: 4,
  },
  {
    h: '出口のふさがり',
    fig: svg(blocked()),
    p: '環道の車が止まると後ろに列ができ、手前の出口で出たい車も動けなくなります。',
    anim: 4.5,
  },
  {
    h: '2 回に分けた横断',
    fig: svg(crossing()),
    p: '歩行者は真ん中の分離島で立ち止まれるので、片側の車だけを見て渡れます。',
    anim: 5,
  },
];
