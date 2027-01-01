/**
 * 「しくみ」の工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .tst-how にある:
 * tst-he 電子、tst-hh 正孔、tst-hi 動けないイオン、tst-hz 空乏層、tst-hl 線、tst-hg 目盛りの線、tst-ht 文字。
 * 押すと動く部品には tst-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { bjt } from './bjt';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="tst-ht${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const rect = (cls: string, x: number, w: number): string =>
  `<rect class="${cls}" x="${f(x)}" y="${TOP}" width="${f(w)}" height="${H}"/>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const minusAt = (x: number, y: number): string => `M${f(x - 2)} ${f(y)}h4`;
const plusAt = (x: number, y: number): string => `${minusAt(x, y)}M${f(x)} ${f(y - 2)}v4`;
const electron = ([x, y]: XY): string =>
  `<circle class="tst-he" cx="${f(x)}" cy="${f(y)}" r="4"/>${path('tst-hm', minusAt(x, y))}`;
const hole = ([x, y]: XY): string =>
  `<circle class="tst-hh" cx="${f(x)}" cy="${f(y)}" r="3.6"/>${path('tst-hm tst-hp', plusAt(x, y))}`;
/** 空乏層に残る動けないイオン。p 型はマイナス、n 型はプラス */
const ion = ([x, y]: XY, plus: boolean): string =>
  `<rect class="tst-hi" x="${f(x - 3.2)}" y="${f(y - 3.2)}" width="6.4" height="6.4" rx="1.4"/>${path('tst-hm', plus ? plusAt(x, y) : minusAt(x, y))}`;
const electrons = (ps: readonly XY[]): string => ps.map(electron).join('');
const holes = (ps: readonly XY[]): string => ps.map(hole).join('');

/* npn 型の層。左からエミッタ 8〜50、ベース 50〜72、コレクタ 72〜142 */
const TOP = 6,
  H = 58,
  E = 50,
  B = 72;
const block = rect('tst-hn', 8, E - 8) + rect('tst-hw', E, B - E) + rect('tst-hn', B, 142 - B);
/** 電極。エミッタは左、コレクタは右、ベースは下 */
const poles = path('tst-hq', 'M4 20V50M146 20V50M54 67H68');
const names =
  text(24, 80, 'エミッタ', 'tst-hd') + text(65, 80, 'ベース', 'tst-hc') + text(116, 80, 'コレクタ', 'tst-hd');
/** コレクタ側の空乏層。幅は w */
const gap = (w: number): string => rect('tst-hz', B - 3, w);
const IONS = [15, 35, 55];

/* 1: 3 つの層。n 型には電子、p 型には正孔が多い */
const LEFT: readonly XY[] = [
    [18, 16],
    [36, 24],
    [20, 42],
    [38, 54],
  ],
  RIGHT: readonly XY[] = [
    [112, 14],
    [132, 24],
    [108, 40],
    [126, 54],
  ];
const layers =
  block +
  poles +
  electrons([...LEFT, ...RIGHT, [86, 24], [88, 52]]) +
  holes([
    [61, 18],
    [61, 36],
    [61, 54],
  ]) +
  names;

/* 2: ベースに電圧がない。コレクタ側の空乏層が広がる */
const stop =
  block +
  rect('tst-hz', E - 4, 8) +
  g('tst-k-wide', gap(30)) +
  poles +
  g('tst-k-show', IONS.map((y) => ion([92, y], true)).join('')) +
  IONS.map((y) => ion([80, y], true)).join('') +
  electrons(LEFT) +
  g('tst-k-back', electrons(RIGHT)) +
  holes([
    [61, 25],
    [61, 46],
  ]) +
  text(24, 80, 'エミッタ', 'tst-hd') +
  text(60, 80, 'ベース', 'tst-hc') +
  text(92, 80, '空乏層') +
  text(128, 80, 'コレクタ', 'tst-hd');

/* 3: ベースに電圧。エミッタ側の空乏層が薄くなり、電子がベースへ、正孔がエミッタへ入る */
const open =
  block +
  g('tst-k-thin', rect('tst-hz', E - 1.5, 3)) +
  gap(26) +
  poles +
  IONS.map((y) => ion([86, y], true)).join('') +
  electrons([
    [16, 15],
    [18, 55],
    [16, 34],
  ]) +
  g(
    'tst-k-in',
    electrons([
      [60, 15],
      [34, 24],
      [62, 36],
      [60, 56],
      [36, 46],
    ]),
  ) +
  g('tst-k-out', hole([42, 35])) +
  electrons(RIGHT) +
  names;

/* 4: 薄いベースの通り抜け。一部だけがベースで正孔と結びつく */
const cross =
  block +
  rect('tst-hz', E - 1.5, 3) +
  gap(26) +
  poles +
  electrons(LEFT) +
  path('tst-hv', 'M78 9H90M87 6.5L90 9L87 11.5') +
  g(
    'tst-k-pass',
    electrons([
      [106, 18],
      [120, 27],
      [104, 38],
      [122, 46],
      [108, 57],
    ]),
  ) +
  g('tst-k-gone', electron([58, 47])) +
  hole([61, 20]) +
  g('tst-k-gone2', hole([64, 47])) +
  g('tst-k-show', '<circle class="tst-hr" cx="61" cy="47" r="5.5"/>') +
  names;

/* 5: ベース電流とコレクタ電流。曲線はページの計算と同じ（コレクタ・エミッタ間電圧 3 V） */
const AX = { x: 26, y: 58, w: 112, h: 48, ib: 5e-4, ic: 0.09 };
const gx = (ib: number): number => AX.x + (ib / AX.ib) * AX.w;
const gy = (ic: number): number => AX.y - (ic / AX.ic) * AX.h;
const sweep = Array.from({ length: 121 }, (_, k) => 0.5 + k * 0.0025).map((v) => bjt('npn', v, v - 3));
/** ベース電流が 0.3 mA のときのコレクタ電流 [A]。前後の点から直線で求める */
const IB = 3e-4,
  NEXT = sweep.findIndex((q) => q.ib >= IB),
  [P0, P1] = [sweep[NEXT - 1], sweep[NEXT]],
  IC = P0.ic + ((P1.ic - P0.ic) * (IB - P0.ib)) / (P1.ib - P0.ib);
const gain =
  path('tst-hl', `M${AX.x} 6V${AX.y}H142`) +
  path('tst-hg', `M${f(gx(IB))} ${AX.y}V${f(gy(IC))}H${AX.x}`) +
  path(
    'tst-ha tst-k-draw',
    line(sweep.filter((q) => q.ib <= AX.ib).map((q): XY => [gx(q.ib), gy(q.ic)])),
    ' pathLength="1"',
  ) +
  `<circle class="tst-hs" cx="${f(gx(IB))}" cy="${f(gy(IC))}" r="3"/>` +
  text(13, gy(IC) - 1, String(Math.round(IC * 1000))) +
  text(13, gy(IC) + 9, 'mA') +
  text(gx(IB), 69, '0.3 mA') +
  text(60, 12, 'コレクタ電流', 'tst-ta') +
  text(116, 81, 'ベース電流');

/** 図記号（ベースは左）。B の点が (x, y) */
const mark = (x: number, y: number): string =>
  path(
    'tst-hl',
    `M${x - 8} ${y}H${x}M${x} ${y - 4}L${x + 10} ${y - 10}V${y - 18}M${x} ${y + 4}L${x + 10} ${y + 10}V${y + 18}`,
  ) +
  path('tst-hl tst-hk', `M${x} ${y - 9}V${y + 9}`) +
  path('tst-hs', `M${x + 9} ${y + 9.4}L${x + 3.6} ${y + 9}L${x + 6.4} ${y + 4.8}Z`);
const bulb = (x: number, y: number): string =>
  `<circle class="tst-hl" cx="${x}" cy="${y}" r="8"/>${path('tst-hl', `M${x - 5.6} ${y - 5.6}L${x + 5.6} ${y + 5.6}M${x + 5.6} ${y - 5.6}L${x - 5.6} ${y + 5.6}`)}`;
const rays = (x: number, y: number): string =>
  path(
    'tst-ha',
    Array.from({ length: 7 }, (_, k) => {
      const a = (k * Math.PI) / 4 - Math.PI / 2 - (3 * Math.PI) / 4,
        [c, s] = [Math.cos(a), Math.sin(a)];
      return `M${f(x + 11 * c)} ${f(y + 11 * s)}L${f(x + 15 * c)} ${f(y + 15 * s)}`;
    }).join(''),
  );

/* 6: スイッチ。遮断では消え、飽和では点く */
const lamp = (x: number): string => mark(x, 47) + bulb(x + 10, 20);
const onOff =
  path('tst-hg', 'M75 6V78') +
  lamp(33) +
  lamp(105) +
  g('tst-k-show', `<circle class="tst-hb" cx="115" cy="20" r="8"/>${bulb(115, 20)}${rays(115, 20)}`) +
  path('tst-ha tst-k-show', 'M78 47H92M89 44L92 47L89 50') +
  text(40, 80, '遮断') +
  text(112, 80, '飽和');

/* 7: 増幅。小さな波がベースに入り、コレクタの電流が大きく変わる */
const wave = (x0: number, w: number, amp: number): string =>
  line(Array.from({ length: 49 }, (_, k): XY => [x0 + (w * k) / 48, 36 - amp * Math.sin((k / 48) * 4 * Math.PI)]));
const amplify =
  path('tst-hg', 'M6 36H48M98 36H144') +
  path('tst-hc2 tst-k-draw', wave(6, 42, 4), ' pathLength="1"') +
  mark(68, 36) +
  path('tst-ha tst-k-draw2', wave(98, 46, 25), ' pathLength="1"') +
  text(28, 80, 'ベース電流', 'tst-tb') +
  text(117, 80, 'コレクタ電流', 'tst-ta');

export const HOW: readonly HowStep[] = [
  {
    h: '3 つの層',
    fig: svg(layers),
    p: 'npn 型では、p 型のベースが n 型のエミッタとコレクタに挟まれています。pnp 型では p 型と n 型が逆になります。',
  },
  {
    h: '電流が流れない状態',
    fig: svg(stop),
    p: 'ベースとエミッタの間に電圧がないと、電子はベースへほとんど入れず、コレクタ電流もほとんど流れません。コレクタ側の境目には空乏層が広がります。',
    anim: 4,
  },
  {
    h: '電流が流れる状態',
    fig: svg(open),
    p: 'ベースとエミッタの間の電圧が 0.7 V ほどになると、多くの電子がベースへ入ります。ベースからエミッタへも、正孔が少し流れます。',
    anim: 4,
  },
  {
    h: '薄いベースを通る電子',
    fig: svg(cross),
    p: 'ベースは薄いので、ほとんどの電子は正孔と結びつく前に空乏層へ届きます。空乏層の電界が、電子をコレクタへ運びます。',
    anim: 4,
  },
  {
    h: '2 つの電流の比',
    fig: svg(gain),
    p: `ベース電流は、エミッタへ流れる正孔と、ベースで起きる再結合の分だけです。この図では、コレクタ電流はベース電流の約 ${Math.round(IC / IB / 10) * 10} 倍です。`,
    anim: 4,
  },
  {
    h: 'スイッチ',
    fig: svg(onOff),
    p: 'ベース電流を止めると遮断、十分に流すと飽和になります。小さな電流で大きな電流をオン・オフできます。',
    anim: 4,
  },
  {
    h: '増幅',
    fig: svg(amplify),
    p: '遮断と飽和の間を活性領域といいます。ベース電流の小さな変化が、コレクタ電流の大きな変化になります。',
    anim: 4.5,
  },
];
