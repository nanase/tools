/**
 * しくみの工程。絵は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .bm-how にある:
 * bm-ln 曲線、bm-gd 目印の細い線、bm-pt 点、bm-u U₁ と U₂ で決まるもの、bm-hs ヒストグラム、bm-cv 分布の曲線、bm-tx 文字。
 * 押すと動く部品には bm-m-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import { mulberry32 } from '@lib/num/rng';
import type { HowStep } from '@lib/ui/how';
import { COS, N, onCurve, P_INF, SIN, superellipse, sweep } from './curve';
import { BINS, binAt, density } from './density';
import { radiusOf } from './radius';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const dot = (cls: string, x: number, y: number, r: number): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${r}"/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="bm-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string, style = ''): string =>
  `<g class="${cls}"${style && ` style="${style}"`}>${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;

/** (x, y) を中心に、曲線を k 倍（px）にした輪 */
const loop = (p: number, x: number, y: number, k: number): string => {
  const rho = superellipse(p),
    ps: XY[] = [];
  for (let i = 0; i < N; i += p >= P_INF ? N / 8 : 24) ps.push([x + rho[i] * COS[i] * k, y - rho[i] * SIN[i] * k]);
  return `${line(ps)}Z`;
};
/** 曲線 p と散らばり方 y で作った n 個の点。中心からの座標で返す */
function points(p: number, y: number, n: number, seed: number): XY[] {
  const rho = superellipse(p),
    swept = new Float64Array(N + 1),
    radius = radiusOf(p, y),
    rnd = mulberry32(seed);
  sweep(rho, swept);
  return Array.from({ length: n }, (_, i) => {
    const c = onCurve(rho, swept, rnd()),
      /* 少ない点でも偏らないよう、U₁ は等間隔に区切った中から選ぶ */
      r = radius.from((i + 1 - rnd()) / n);
    return [c[0] * r, c[1] * r];
  });
}
const cloud = (at: readonly XY[], x: number, y: number, k: number, lim: number, r = 0.9): string =>
  at
    .filter((q) => Math.abs(q[0]) < lim && Math.abs(q[1]) < lim)
    .map((q) => dot('bm-pt', x + q[0] * k, y - q[1] * k, r))
    .join('');
/** 限りなく高くなる分布を切る高さ */
const TALL = 21;
/** 分布の曲線。x を中心、base を底にして、横を k 倍、縦を h 倍にする */
function law(p: number, y: number, x: number, base: number, k: number, h: number, lim: number): string {
  const { d } = density(superellipse(p), radiusOf(p, y), 0),
    ps: XY[] = [];
  for (let i = 0; i < BINS; i += 3)
    if (Math.abs(binAt(i)) <= lim) ps.push([x + binAt(i) * k, base - Math.min(TALL, d[i] * h)]);
  return path('bm-cv', line(ps));
}

/* 1: 0 から 1 までの目盛りの上の 2 つの値。薄いマークは、ほかのときに出た値 */
const U1 = 0.3,
  U2 = 0.35;
const S0 = 34,
  S1 = 132,
  onScale = (u: number): number => S0 + (S1 - S0) * u;
const scale = (y: number, u: number, name: string, cls: string, seed: number): string => {
  const rnd = mulberry32(seed),
    others = Array.from({ length: 16 }, (_, i) => `M${f(onScale((i + rnd()) / 16))} ${y - 5}v10`).join('');
  return (
    path('bm-gd', others) +
    path('bm-ln', `M${S0} ${y}H${S1}M${S0} ${y - 6}v12M${S1} ${y - 6}v12`) +
    text(17, y + 4, name) +
    text(S0, y + 17, '0', 'bm-sm') +
    text(S1, y + 17, '1', 'bm-sm') +
    g(cls, dot('bm-u', onScale(u), y, 4.5))
  );
};
const uniform = scale(22, U1, 'U₁', 'bm-m-left', 3) + scale(58, U2, 'U₂', 'bm-m-right', 8);

/* 2: U₁ の目盛りと、値ごとの輪。小さい値ほど輪が大きい */
const RINGS = [0.9, 0.7, 0.5, 0.1],
  RK = 17,
  CX = 100,
  CY = 42,
  reach = (u: number): number => Math.sqrt(-2 * Math.log(u)),
  rungs = (u: number): number => 74 - 62 * (1 - u);
const radius =
  path('bm-ln', 'M30 12V74M25 12h10M25 74h10') +
  text(16, 15.5, '0', 'bm-sm') +
  text(16, 77.5, '1', 'bm-sm') +
  text(14, 46, 'U₁') +
  RINGS.map((u) => path('bm-gd', `M26 ${f(rungs(u))}h8`) + path('bm-gd', loop(2, CX, CY, reach(u) * RK))).join('') +
  g('bm-m-down', dot('bm-u', 30, rungs(U1), 4)) +
  g('bm-m-grow', path('bm-ring', loop(2, CX, CY, reach(U1) * RK), ' vector-effect="non-scaling-stroke"')) +
  dot('bm-ink', CX, CY, 1.6);

/* 3: 扇形の面積が全体の U₂ 倍になる所 */
const R3 = 35,
  turn = 2 * Math.PI * U2,
  tip: XY = [75 + R3 * Math.cos(turn), 42 - R3 * Math.sin(turn)];
const place =
  `<g transform="translate(75 42) scale(1 -1)"><circle class="bm-pie bm-m-pie" r="${R3 / 2}" pathLength="1"/></g>` +
  path('bm-ln', loop(2, 75, 42, R3)) +
  path('bm-gd', `M75 42H${75 + R3}`) +
  g('bm-m-turn', path('bm-ring', line([[75, 42], tip])) + dot('bm-u', tip[0], tip[1], 4.5)) +
  g('bm-m-add3', text(82, 28, '面積 U₂', 'bm-sm'));

/* 4: 点が集まり、x だけを数えると分布になる */
const NORMAL = points(2, 0, 150, 5),
  BAR = 0.5,
  bars = Array.from({ length: 13 }, (_, i) => {
    const x = (i - 6) * BAR,
      h = 40 * (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) + 0.2;
    return path('bm-hs', `M${f(75 + (x - 0.44 * BAR) * 15)} 78v${f(-h)}h${f(0.88 * BAR * 15)}V78Z`);
  }).join('');
const gather =
  [0, 1, 2]
    .map((k) =>
      g(
        `bm-m-add${k + 1}`,
        cloud(
          NORMAL.filter((_, i) => i % 3 === k),
          75,
          27,
          11,
          2.3,
        ),
      ),
    )
    .join('') +
  path('bm-ln', 'M24 78H126') +
  g('bm-m-rise', bars) +
  law(2, 0, 75, 78, 15, 40, 3.1) +
  text(136, 81, 'x', 'bm-it');

/* 5: x の値ごとの y の広がり。左は変わらず、右は端で狭くなる */
const panel = (x: number, at: readonly XY[], k: number): string => cloud(at, x, 34, k, 2.4);
const wide = (x: number, half: number, cls = ''): string =>
  path(`bm-span${cls && ` ${cls}`}`, `M${x} ${34 - half}V${34 + half}`);
const FAR5 = 0.8,
  SAME = 26,
  DISK = 30;
const free =
  panel(38, points(2, 0, 110, 11), 12) +
  wide(38, SAME, 'bm-pale') +
  g('bm-m-side', wide(38 + 17, SAME)) +
  panel(112, points(2, -0.6, 110, 12), DISK / 2) +
  path('bm-gd', loop(2, 112, 34, DISK)) +
  wide(112, DISK, 'bm-pale') +
  g('bm-m-side2', wide(112 + FAR5 * DISK, DISK * Math.sqrt(1 - FAR5 ** 2))) +
  text(38, 80, '独立') +
  text(112, 80, '独立でない');

/* 6・7: 点の散らばりと x の分布を 3 つ並べる */
interface Sample {
  name: string;
  p: number;
  y: number;
  /** 点と分布の横の倍率、分布の縦の倍率 */
  k: number;
  h: number;
  /** 点の数と半径 */
  n?: number;
  r?: number;
}
const trio = (samples: readonly Sample[]): string =>
  samples
    .map(({ name, p, y, k, h, n = 80, r = 0.8 }, i) => {
      const x = 27 + i * 48,
        lim = 21 / k,
        end = radiusOf(p, y).end;
      return g(
        `bm-m-add${i + 1}`,
        path('bm-ln', loop(p, x, 23, Number.isFinite(end) ? end * k : k)) +
          cloud(points(p, y, n, 20 + i), x, 23, k, lim, r) +
          path('bm-gd', `M${x - 22} 68H${x + 22}`) +
          law(p, y, x, 68, k, h, lim) +
          text(x, 81, name),
      );
    })
    .join('');
const radii = trio([
  { name: '半円', p: 2, y: -0.6, k: 9.5, h: 48 },
  { name: '逆正弦', p: 2, y: -1, k: 14, h: 40, n: 26, r: 1.7 },
  { name: 'コーシー', p: 2, y: 0.75, k: 5.5, h: 48 },
]);
const shapes = trio([
  { name: 'ラプラス', p: 1, y: 0, k: 7, h: 36 },
  { name: '正規', p: 2, y: 0, k: 8, h: 42 },
  { name: '一様', p: P_INF, y: 0, k: 18, h: 34 },
]);

export const STEPS: readonly HowStep[] = [
  {
    h: '2 つの一様乱数',
    fig: svg(uniform),
    p: '0 から 1 までの一様乱数を 2 つ作り、U₁ と U₂ とします。',
    anim: 4,
  },
  {
    h: 'U₁ で決まる半径',
    fig: svg(radius),
    p: 'U₁ から半径を求めます。0 に近いほど大きな半径になります。',
    anim: 4,
  },
  {
    h: 'U₂ で決まる位置',
    fig: svg(place),
    p: '扇形の面積が円全体の U₂ 倍になる向きに点を置きます。',
    anim: 4,
  },
  {
    h: '点の集まりと分布',
    fig: svg(gather),
    p: '点をたくさん集めると、x の分布も y の分布も正規分布になります。',
    anim: 4,
  },
  {
    h: 'x と y の独立性',
    fig: svg(free),
    p: 'x がどの値でも y の散らばり方が同じなら、x と y は独立です。',
    anim: 4,
  },
  {
    h: '半径の式と分布',
    fig: svg(radii),
    p: '半径の式を変えると分布も変わりますが、円で独立になるのは正規分布だけです。',
    anim: 4,
  },
  {
    h: '曲線の形と分布',
    fig: svg(shapes),
    p: '曲線の形も一緒に変えると、ラプラス分布や一様分布でも独立になります。',
    anim: 4,
  },
];
