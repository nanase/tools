/**
 * 「しくみ」のパネルの工程。図は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .gy-how にある:
 * gy-em 空の縦穴、gy-wt 水、gy-h1〜gy-h3 温まった水（3 が最も熱い）、gy-rk 岩、gy-ar 矢印、gy-bb 泡、gy-jt 噴き上がる水、
 * gy-st 蒸気、gy-ax・gy-gd グラフの軸と目印、gy-bl・gy-old 沸点と前の沸点、gy-tp 水温、gy-ov 沸く範囲、gy-tx 文字（gy-tb 沸点・gy-tw 水温）。
 * 押すと動く部品には gy-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { GRAVITY, tsat } from './steam';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (p: readonly XY[]): string => `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
const text = (x: number, y: number, s: string, anchor = 'start', cls = ''): string =>
  `<text class="gy-tx${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const box = (c: string, y: number, h: number): string =>
  `<rect class="${c}" x="40" y="${y}" width="56" height="${h}"/>`;
/** 横の空洞に掛からない、縦穴の中だけの水 */
const hot = (c: string, y: number): string => `<rect class="${c}" x="72" y="${y}" width="24" height="${86 - y}"/>`;
const g = (c: string, body: string): string => `<g class="${c}">${body}</g>`;
/** 先に矢じりの付いた矢印 */
const arrow = ([x0, y0]: XY, [x1, y1]: XY): string => {
  const a = Math.atan2(y1 - y0, x1 - x0),
    tip = (d: number): XY => [x1 - 5 * Math.cos(a + d), y1 - 5 * Math.sin(a + d)];
  return path(
    'gy-ar',
    `${line([
      [x0, y0],
      [x1, y1],
    ])}${line([tip(0.5), [x1, y1], tip(-0.5)])}`,
  );
};
const bubbles = (p: readonly (readonly [number, number, number])[]): string =>
  p.map(([x, y, r]) => `<circle class="gy-bb" cx="${x}" cy="${y}" r="${r}"/>`).join('');

/** 縦穴と横の空洞をくり抜いた岩。水はこの下に敷いた長方形で表し、縦穴の外は隠れる。図面の端まで届くよう、大きめに描く */
const ROCK = path(
  'gy-rk',
  'M-40 21Q30 12 75 12L77 22L76 30L78.4 34.5V36.5L73 39L74 45L76.5 48L75 53L76 60H69Q66 54 56 54Q43 54 43 61Q43 68 56 69Q65 69 69 64H76' +
    'L72 72V78L77 82H83L87 79L88 72L84 65L85 60L92 54L83.5 48L86 45L87 39L81.6 36.5V34.5L84 30L83 22L85 12Q130 12 200 21V120H-40Z',
);
/** 空の縦穴 */
const EMPTY = '<path class="gy-em" d="M75 12H85V22H96V84H40V22H75Z"/>';
/** 狭い所と、静かな間の水面・しぶきの後の水面の高さ */
const NECK_Y = 36,
  FULL_Y = 26,
  LOW_Y = 32;

/* 1: 深い所の熱水と周りの地下水が入り、水面が上がる */
const filling = (): string =>
  EMPTY +
  g('gy-k-fill', box('gy-wt', FULL_Y, 60)) +
  ROCK +
  arrow([60, 79], [70, 79]) +
  arrow([97, 43], [88, 43]) +
  text(57, 82.5, '熱水', 'end') +
  text(100, 46.5, '冷たい地下水');

/* 2: 深さと沸点。水面の下の圧力から沸点を求め、100 °C を超える深さに目印を付ける */
function boiling(): string {
  const X = (t: number): number => 34 + ((t - 90) / 35) * 104,
    Y = (d: number): number => 14 + d * 3.7,
    curve: XY[] = Array.from({ length: 17 }, (_, d) => [X(tsat(77000 + 0.75 * 955 * GRAVITY * d)), Y(d)]);
  return (
    path('gy-gd', `M${f(X(100))} 12V78`) +
    path('gy-ax', 'M34 80V12H146') +
    `<path class="gy-bl gy-k-draw" pathLength="1" d="${line(curve)}"/>` +
    text(90, 8.5, '温度', 'middle') +
    `<text class="gy-tx" x="25" y="46" text-anchor="middle" transform="rotate(-90 25 46)">深さ</text>` +
    text(67, 77, '100 °C') +
    text(98, 36, '沸点', 'start', ' gy-tb')
  );
}

/* 3: 底から温まる。狭い所の上の水が重しになって押さえる。熱の矢印が入るよう、全体を少し上げる */
const heating = (): string =>
  '<g transform="translate(0 -5)">' +
  box('gy-wt', FULL_Y, 60) +
  g('gy-k-h1', box('gy-h1', 46, 40)) +
  g('gy-k-h2', hot('gy-h2', 58)) +
  g('gy-k-h3', hot('gy-h3', 70)) +
  ROCK +
  path('gy-ld', `M74 ${NECK_Y}H86`) +
  arrow([80, 14], [80, 24]) +
  text(91, 31, '重しの水') +
  text(99, 88.5, '地下の熱') +
  g(
    'gy-k-up',
    path(
      'gy-ht',
      'M66.5 89V87H64.5L68 83L71.5 87H69.5V89ZM78.5 90V88H76.5L80 84L83.5 88H81.5V90ZM90.5 89V87H88.5L92 83L95.5 87H93.5V89Z',
    ),
  ) +
  '</g>';

/* 4: 横の空洞の泡が上がり、狭い所の上の水がしぶきになって飛ぶ */
const splash = (): string =>
  EMPTY +
  box('gy-wt', LOW_Y, 54) +
  g('gy-k-drop', `<rect class="gy-wt" x="70" y="${FULL_Y}" width="20" height="8"/>`) +
  box('gy-h1', 46, 40) +
  hot('gy-h2', 58) +
  hot('gy-h3', 70) +
  ROCK +
  bubbles([
    [51, 58.5, 2],
    [57, 57.5, 2.4],
    [62.5, 59.5, 1.8],
    [68.5, 61.8, 1.5],
  ]) +
  g(
    'gy-k-side',
    g(
      'gy-k-rise',
      bubbles([
        [79.5, 44, 2.2],
        [82, 49, 1.6],
        [79, 53, 1.8],
      ]),
    ),
  ) +
  g(
    'gy-k-spl',
    [
      [72, 6, 1.5],
      [76, 3.5, 1.8],
      [80.5, 2.6, 2],
      [85, 4.4, 1.7],
      [89, 7.4, 1.4],
    ]
      .map(([x, y, r]) => `<circle class="gy-jt" cx="${x}" cy="${y}" r="${r}"/>`)
      .join(''),
  ) +
  text(36, 50, '横の空洞', 'middle') +
  text(94, 24, 'しぶき');

/* 5: 重しが減ると沸点の線が左へ動き、水温の線が沸点を超えた所が一斉に沸く */
function flashing(): string {
  const temp: XY[] = [
      [50, 12],
      [60, 28],
      [74, 44],
      [92, 58],
      [105, 70],
      [109, 80],
    ],
    boil: XY[] = [
      [56, 12],
      [66, 28],
      [76, 44],
      [85, 58],
      [92, 70],
      [97, 80],
    ],
    /* 2 本の線の交点。ここより深い所だけが沸く */
    cross: XY = [78, 47.1],
    shift = 24,
    old = boil.map(([x, y]): XY => [x + shift, y]);
  return (
    g('gy-k-show', path('gy-ov', `${line([cross, ...temp.slice(3), ...boil.slice(3).reverse()])}Z`)) +
    path('gy-ax', 'M34 80V12H146') +
    path('gy-old', line(old)) +
    path('gy-tp', line(temp)) +
    g('gy-k-shift', path('gy-bl', line(boil))) +
    text(90, 8.5, '温度', 'middle') +
    `<text class="gy-tx" x="25" y="46" text-anchor="middle" transform="rotate(-90 25 46)">深さ</text>` +
    text(84, 75, '沸点', 'end', ' gy-tb') +
    text(55, 32, '水温', 'end', ' gy-tw') +
    arrow([90, 34], [75, 34])
  );
}

/* 6: 狭い所から噴き上がる。地表を下げて、上に柱を描く */
const jet = (): string =>
  g(
    'gy-k-st',
    [
      [92, 22, 10],
      [104, 18, 12],
      [98, 34, 9],
      [117, 24, 9],
    ]
      .map(([x, y, r]) => `<circle class="gy-st" cx="${x}" cy="${y}" r="${r}"/>`)
      .join(''),
  ) +
  g('gy-k-jet', path('gy-jt', 'M77.6 58Q75 26 70 14Q74 5 80 4Q87 5 91 14Q85 26 82.4 58Z')) +
  '<rect class="gy-jt" x="66" y="54" width="28" height="66"/>' +
  path(
    'gy-rk',
    'M-40 60Q30 53 76.6 53L78 60L77 66L78.4 70V72L72 76L71 120H-40ZM83.4 53Q130 53 200 60V120H89L88 76L81.6 72V70L83.4 66L82 60Z',
  ) +
  bubbles([
    [76, 82, 1.8],
    [80, 78, 2.2],
    [84, 83, 2],
    [77, 90, 2.4],
    [82, 93, 1.8],
  ]) +
  text(94, 74, '狭い所') +
  text(116, 46, '蒸気と熱水', 'middle');

const svg = (body: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '水が溜まる',
    fig: svg(filling()),
    p: '噴出が終わった縦穴に、深い所の熱水と周りの冷たい地下水が流れ込みます。',
    anim: 4,
  },
  {
    h: '深い所の沸点',
    fig: svg(boiling()),
    p: '深い所ほど上の水の重さで圧力が高く、100 °C を超えても沸きません。',
    anim: 3.5,
  },
  {
    h: '重しと熱',
    fig: svg(heating()),
    p: '狭い所より上の水が重しになって沸くのを抑え、下の水に熱が溜まります。',
    anim: 4,
  },
  {
    h: 'しぶき',
    fig: svg(splash()),
    p: '横の空洞から上がった泡が、重しの水をしぶきにして外へ飛ばします。',
    anim: 4,
  },
  {
    h: '一斉の沸騰',
    fig: svg(flashing()),
    p: '重しが減ると圧力と一緒に沸点も下がり、深い所の水が一斉に沸きます。',
    anim: 4,
  },
  {
    h: '噴出',
    fig: svg(jet()),
    p: '水の一部が蒸気になって大きくふくらみ、熱水と一緒に狭い所から噴き出します。',
    anim: 4,
  },
];
