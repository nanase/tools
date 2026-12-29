/**
 * 「しくみ」の工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .dio-how にある:
 * dio-he 電子、dio-hh 正孔、dio-hi 動けないイオン、dio-hz 空乏層、dio-hl 線、dio-hg 目盛りの線、dio-ht 文字。
 * 押すと動く部品には dio-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { current, kindOf } from './device';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="dio-ht${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const rect = (cls: string, x: number, w: number): string =>
  `<rect class="${cls}" x="${f(x)}" y="${TOP}" width="${f(w)}" height="${H}"/>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const minusAt = (x: number, y: number): string => `M${f(x - 2)} ${f(y)}h4`;
const plusAt = (x: number, y: number): string => `${minusAt(x, y)}M${f(x)} ${f(y - 2)}v4`;
const electron = ([x, y]: XY): string =>
  `<circle class="dio-he" cx="${f(x)}" cy="${f(y)}" r="4"/>${path('dio-hm', minusAt(x, y))}`;
const hole = ([x, y]: XY): string =>
  `<circle class="dio-hh" cx="${f(x)}" cy="${f(y)}" r="3.6"/>${path('dio-hm dio-hp', plusAt(x, y))}`;
/** 動けないイオン。p 型はマイナス、n 型はプラス */
const ion = ([x, y]: XY, plus: boolean): string =>
  `<rect class="dio-hi" x="${f(x - 3.6)}" y="${f(y - 3.6)}" width="7.2" height="7.2" rx="1.6"/>${path('dio-hm', plus ? plusAt(x, y) : minusAt(x, y))}`;

/* 接合の図。左が p 型、右が n 型で、接合面は x = 75 */
const TOP = 8,
  H = 60,
  MID = 75;
/** 右の n 型の位置。左の p 型は左右を返す */
const flip = ([x, y]: XY): XY => [2 * MID - x, y];
const block = rect('dio-hw', 8, 67) + rect('dio-hn', MID, 67);
const names = text(38, 80, 'p 型', 'dio-hc') + text(112, 80, 'n 型', 'dio-hd');
const poles = (p: string, n: string): string =>
  text(38, 80, `p 型（${p}）`, 'dio-hc') + text(112, 80, `n 型（${n}）`, 'dio-hd');
/** 両側の半分ずつに同じ並びで置く */
const both = (ps: readonly XY[]): string => ps.map((p) => hole(flip(p)) + electron(p)).join('');
const ions = (dx: number): string =>
  [17, 38, 59].map((y) => ion([MID - dx, y], false) + ion([MID + dx, y], true)).join('');
const FAR: readonly XY[] = [
  [104, 20],
  [122, 15],
  [134, 32],
  [110, 42],
  [128, 52],
  [105, 60],
];

/* 1: 接合面の近くの電子と正孔が打ち消し合い、空乏層ができる */
const NEAR: readonly XY[] = [
  [84, 17],
  [84, 38],
  [84, 59],
];
const junction =
  block +
  g('dio-k-show', rect('dio-hz', 61, 28) + ions(7)) +
  both(FAR) +
  g('dio-k-gone', NEAR.map(electron).join('')) +
  g('dio-k-gone dio-k-gone2', NEAR.map((p) => hole(flip(p))).join('')) +
  names +
  text(MID, 80, '空乏層');

/* 2: 順方向。空乏層が薄くなり、電子と正孔が接合面へ進む */
const forward =
  block +
  g('dio-k-thin', rect('dio-hz', 71, 8)) +
  g(
    'dio-k-left',
    (
      [
        [84, 28],
        [100, 16],
        [100, 48],
        [116, 32],
        [128, 20],
        [128, 56],
      ] as const
    )
      .map(electron)
      .join(''),
  ) +
  g(
    'dio-k-right',
    (
      [
        [66, 44],
        [50, 24],
        [50, 58],
        [34, 40],
        [22, 20],
        [22, 54],
      ] as const
    )
      .map(hole)
      .join(''),
  ) +
  poles('+', '−');

/* 3: 逆方向。電子と正孔が両端へ引かれ、空乏層が広がる */
const reverse =
  block +
  g('dio-k-wide', rect('dio-hz', 45, 60)) +
  ions(7) +
  g('dio-k-show', ions(20)) +
  g(
    'dio-k-back',
    (
      [
        [114, 18],
        [114, 42],
        [128, 30],
        [128, 56],
      ] as const
    )
      .map(electron)
      .join(''),
  ) +
  g(
    'dio-k-back2',
    (
      [
        [36, 18],
        [36, 42],
        [22, 30],
        [22, 56],
      ] as const
    )
      .map(hole)
      .join(''),
  ) +
  poles('−', '+');

/* 4: 電流が流れ始める電圧。曲線はページの計算と同じ */
const AX = { x: 18, y: 67, w: 124, h: 56, v: 1, a: 0.1 };
const sx = (v: number): number => AX.x + (v / AX.v) * AX.w;
const curve = (id: string, cls: string): string => {
  const ps: XY[] = [];
  for (let v = 0; v <= AX.v; v += 0.01) {
    const y = AX.y - (current(kindOf(id), v) * AX.h) / AX.a;
    if (y < 20) break;
    ps.push([sx(v), y]);
  }
  return path(`${cls} dio-k-draw`, line(ps), ' pathLength="1"');
};
const start =
  path('dio-hl', `M${AX.x} 8V${AX.y}H${AX.x + AX.w}`) +
  path('dio-hg', `M${f(sx(0.25))} 19V${AX.y}M${f(sx(0.7))} 19V${AX.y}`) +
  curve('sb', 'dio-ha') +
  curve('pn', 'dio-hb') +
  text(sx(0.25), 79, '0.25 V') +
  text(sx(0.7), 79, '0.7 V') +
  text(sx(0.25) + 2, 14, 'ショットキー', 'dio-ta') +
  text(sx(0.7), 14, '整流用', 'dio-tb');

/* 5: ブリッジ整流。マイナスの半分を裏返す */
const wave = (x0: number, w: number, fn: (u: number) => number): string => {
  const ps: XY[] = [];
  for (let i = 0; i <= 48; i++) ps.push([x0 + (w * i) / 48, 38 - 24 * fn(Math.sin((i / 48) * 4 * Math.PI))]);
  return line(ps);
};
const bridge =
  path('dio-hg', 'M6 38H50M100 38H144') +
  path(
    'dio-hb dio-k-draw',
    wave(6, 44, (u) => u),
    ' pathLength="1"',
  ) +
  path('dio-hl', 'M54 38h6M90 38h6') +
  path('dio-hl dio-hf', 'M60 23h30v30H60z') +
  path('dio-hs', 'M69 31L82 38L69 45Z') +
  path('dio-hl', 'M65 38H86M82 30V46') +
  path('dio-ha dio-k-draw2', wave(100, 44, Math.abs), ' pathLength="1"') +
  text(28, 80, '交流') +
  text(122, 80, '整流後');

/* 6: ツェナーダイオード。入力が揺れても、出力の電圧は一定になる */
const ripple = Array.from({ length: 61 }, (_, i): XY => [18 + i * 2, 24 - 9 * Math.sin((i / 60) * 5 * Math.PI)]);
const zener =
  path('dio-hl', 'M18 6V70H142') +
  path('dio-hb dio-k-draw', line(ripple), ' pathLength="1"') +
  path('dio-ha dio-k-draw', 'M18 49H138', ' pathLength="1"') +
  text(124, 9, '入力', 'dio-tb') +
  text(124, 61, '出力', 'dio-ta') +
  text(34, 61, '5.1 V');

/* 7: 光が空乏層で電子と正孔を作り、左右へ分かれる */
const photo =
  block +
  rect('dio-hz', 47, 56) +
  path('dio-hx dio-k-fly', 'M75 2q-4 3.5 0 7t0 7 0 7 0 7M71 26L75 32L79 26') +
  g('dio-k-born', electron([96, 40])) +
  g('dio-k-born dio-k-born2', hole([54, 40])) +
  path('dio-hl dio-k-show', 'M82 40H88M86 37.5L89 40L86 42.5M68 40H62M64 37.5L61 40L64 42.5') +
  [16, 38, 58].map((y) => electron([124, y]) + hole([26, y])).join('') +
  names;

/* 8: 可変容量。空乏層の幅はコンデンサの極板の間隔にあたる */
const varicap =
  `<g transform="translate(0 -1) scale(1 .68)">${rect('dio-hw', 8, 67)}${rect('dio-hn', MID, 67)}${g('dio-k-wide', rect('dio-hz', 45, 60))}</g>` +
  g('dio-k-back', electron([116, 16]) + electron([130, 24]) + electron([116, 34])) +
  g('dio-k-back2', hole([34, 16]) + hole([20, 24]) + hole([34, 34])) +
  path('dio-hl', 'M8 58H45M105 58H142') +
  g('dio-k-back2', path('dio-hl', 'M29 58H45') + path('dio-hl dio-hk', 'M45 49V67')) +
  g('dio-k-back', path('dio-hl', 'M105 58H121') + path('dio-hl dio-hk', 'M105 49V67')) +
  text(75, 80, '極板の間隔');

export const HOW: readonly HowStep[] = [
  {
    h: 'pn 接合と空乏層',
    fig: svg(junction),
    p: 'p 型の正孔と n 型の電子が接合面の近くで結びつき、どちらもほとんどない空乏層ができます。',
    anim: 4,
  },
  {
    h: '順方向の電圧',
    fig: svg(forward),
    p: 'p 型をプラス側につなぐと空乏層が薄くなり、電子と正孔が接合面を越えて電流が流れます。',
    anim: 4,
  },
  {
    h: '逆方向の電圧',
    fig: svg(reverse),
    p: 'n 型をプラス側につなぐと電子と正孔が両端へ引かれ、空乏層が広がって電流はほとんど流れません。',
    anim: 4,
  },
  {
    h: '流れ始める電圧',
    fig: svg(start),
    p: '電流は電圧が少し上がるだけで急に増え、ショットキーは整流用より低い電圧で流れ始めます。',
    anim: 4,
  },
  {
    h: '交流の整流',
    fig: svg(bridge),
    p: 'ダイオード 4 個のブリッジを通すと、交流のマイナス側の波もプラス側へそろいます。',
    anim: 4.5,
  },
  {
    h: '電圧の安定化',
    fig: svg(zener),
    p: 'ツェナーダイオードは逆方向でも決まった電圧で電流が流れ、出力をほぼ一定に保ちます。',
    anim: 4,
  },
  {
    h: '光の検出',
    fig: svg(photo),
    p: 'フォトダイオードの空乏層に光が当たると電子と正孔が生まれ、逆方向の電流が流れます。',
    anim: 4,
  },
  {
    h: '静電容量の変化',
    fig: svg(varicap),
    p: '可変容量ダイオードは逆方向の電圧を上げるほど空乏層が広がり、静電容量が小さくなります。',
    anim: 4,
  },
];
