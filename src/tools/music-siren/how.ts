/**
 * しくみの工程。絵は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .msr-how にある:
 * msr-so 外側の筒、msr-ro 回る筒、msr-lo ふた、msr-hn ラッパ、msr-air 空気、msr-wv 音の波、msr-ln 線、msr-tx 文字。
 * 押すと動く部品には msr-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import { AIR0, absorption } from '@lib/audio/air';
import { dbToAmp } from '@lib/num/db';
import type { HowStep } from '@lib/ui/how';
import { harm, soften } from './core';
import { WIDTH } from './spec';

type XY = readonly [x: number, y: number];
const TAU = Math.PI * 2;
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="msr-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const rect = (cls: string, x: number, y: number, w: number, h: number, r = 0): string =>
  `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${r}"/>`;
const circle = (cls: string, x: number, y: number, r: number): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const g = (cls: string, body: string, style = ''): string =>
  `<g class="${cls}"${style && ` style="${style}"`}>${body}</g>`;
/** (x, y) を中心に回る・広がる部品 */
const about = (x: number, y: number, more = ''): string => `transform-origin:${f(x)}px ${f(y)}px${more}`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
/** 中心から角度 a [周]（上が 0、右回り）の点 */
const polar = (x: number, y: number, r: number, a: number): XY => [
  x + r * Math.sin(a * TAU),
  y - r * Math.cos(a * TAU),
];
const arrow = (cls: string, a: XY, b: XY, k = 3.4): string => {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]),
    e = (s: number): XY => [b[0] - k * Math.cos(t + s * 0.6), b[1] - k * Math.sin(t + s * 0.6)];
  return path(cls, `${line([a, b])}${line([e(1), b, e(-1)])}`);
};
/** 穴の並ぶ輪。穴の真ん中が角度 off から n 等分の所に来る */
function ring(cls: string, x: number, y: number, r0: number, r1: number, n: number, off = 0, wide = WIDTH): string {
  let d = '';
  for (let k = 0; k < n; k++) {
    const a = off + (k + wide / 2) / n,
      b = off + (k + 1 - wide / 2) / n,
      [p, q, u, v] = [polar(x, y, r1, a), polar(x, y, r1, b), polar(x, y, r0, b), polar(x, y, r0, a)];
    d += `M${f(p[0])} ${f(p[1])}A${r1} ${r1} 0 0 1 ${f(q[0])} ${f(q[1])}L${f(u[0])} ${f(u[1])}A${r0} ${r0} 0 0 0 ${f(v[0])} ${f(v[1])}Z`;
  }
  return path(cls, d);
}
const each = (n: number, fn: (k: number) => string): string => Array.from({ length: n }, (_, k) => fn(k)).join('');

/* 1: 羽根が真ん中の空気を外へ送る */
const O: XY = [75, 42],
  fan =
    g(
      'msr-k-spin',
      ring('msr-ro', ...O, 23.5, 28, 8, 1 / 16) +
        each(8, (k) =>
          path(
            'msr-bl',
            line([polar(...O, 6, k / 8 + 0.05), polar(...O, 15, k / 8 + 0.035), polar(...O, 23.5, k / 8)]),
          ),
        ) +
        circle('msr-hub', ...O, 6),
      about(...O),
    ) +
    ring('msr-so', ...O, 29.5, 34, 8, 1 / 16) +
    each(8, (k) =>
      g('msr-k-out', arrow('msr-air', polar(...O, 12, (k + 0.55) / 8), polar(...O, 23, (k + 0.5) / 8), 3), about(...O)),
    );

/* 2: 穴が重なる。上が外側の筒、下が回る筒 */
const GAP = 30,
  slab = (cls: string, y: number, x0: number, x1: number): string => each(5, (k) => rect(cls, x0 + k * GAP, y, x1, 11)),
  meet =
    slab('msr-so', 30, 7, 16) +
    g('msr-k-slide', slab('msr-ro', 43, 7, 16)) +
    each(4, (k) => g('msr-k-late', arrow('msr-air', [30 + k * GAP, 62], [30 + k * GAP, 18], 4.5))) +
    text(75, 12, '外側の筒') +
    text(75, 78, '回る筒');

/* 3: 1 周で 8 回 */
const pulses = (x: number, y: number, w: number, n: number, h: number): string =>
  line(Array.from({ length: n * 24 + 1 }, (_, i) => [x + (w * i) / (n * 24), y - h * Math.sin((i / 12) * Math.PI)]));
const count =
  g('msr-k-turn', ring('msr-ro', 33, 38, 19, 26, 8) + circle('msr-ax', 33, 38, 2.4), about(33, 38)) +
  path('msr-wv msr-k-draw', pulses(70, 38, 74, 8, 13), ' pathLength="1"') +
  text(107, 19, '1 回転で 8 回') +
  text(75, 79, '8 個 × 毎秒 55 回転 ＝ 440 Hz');

/* 4: 穴の数と階名 */
const SCALE = [
    [8, 'ド'],
    [9, 'レ'],
    [10, 'ミ'],
    [12, 'ソ'],
  ] as const,
  scale = SCALE.map(([n, s], k) => {
    const x = 21 + k * 36;
    return g('msr-k-each', ring('msr-ro', x, 34, 11, 16.5, n) + text(x, 37.5, String(n)) + text(x, 69, s), `--n:${k}`);
  }).join('');

/* 5: ふた。真ん中の筒だけが開いて鳴る */
const DRUM = [29, 75, 121] as const,
  lids = DRUM.map((x, k) => {
    const open = k === 1,
      lid = (s: number): string => path('msr-lo', `M${x} 25A17 17 0 0 ${s > 0 ? 1 : 0} ${x} 59`),
      both = [-1, 1]
        .map((s) =>
          open ? g(s > 0 ? 'msr-k-right' : 'msr-k-left', lid(s), `transform:translateX(${s * 4.5}px)`) : lid(s),
        )
        .join('');
    return (
      ring('msr-ro', x, 42, 7.5, 10.5, 8) +
      ring('msr-so', x, 42, 11.5, 14.5, 8) +
      circle('msr-ax', x, 42, 1.8) +
      both +
      (open
        ? [-1, 1].map((s) => g('msr-k-late', arrow('msr-air', [x, 42 + s * 8], [x, 42 + s * 32], 4.5))).join('')
        : '')
    );
  }).join('');

/* 6: 手回しの音の高さ。回し始めと離した後で変わる */
const RISE: XY[] = Array.from({ length: 61 }, (_, i) => {
    const t = i / 60,
      top = 1 - Math.exp(-0.55 / 0.14),
      v = t < 0.55 ? 1 - Math.exp(-t / 0.14) : top * Math.exp(-(t - 0.55) / 0.2);
    return [14 + 126 * t, 66 - 46 * v];
  }),
  hand =
    path('msr-ln', 'M14 14V66H142') +
    path('msr-ln msr-dash', 'M83.3 14V66') +
    path('msr-wv msr-thick msr-k-draw', line(RISE), ' pathLength="1"') +
    text(48, 79, '回す') +
    text(112, 79, '離す') +
    text(30, 11, '音の高さ');

/* 7: 霧笛。箱の圧縮空気が筒の穴から入り、ラッパから出る */
const fog =
  path('msr-box', 'M18 20H62V64H18Z') +
  g('msr-k-turn', ring('msr-ro', 40, 42, 10, 14, 6), about(40, 42)) +
  path('msr-hn', 'M62 35C86 34 96 28 106 14V70C96 56 86 50 62 49Z') +
  each(6, (k) => arrow('msr-air', polar(40, 42, 20.5, k / 6), polar(40, 42, 7.5, k / 6), 3)) +
  arrow('msr-air', [2, 42], [15, 42], 4) +
  arrow('msr-air', [40, 42], [84, 42], 4.5) +
  each(3, (k) =>
    g(
      'msr-k-each',
      path('msr-wv', `M${112 + k * 10} ${f(28 - k * 4)}Q${f(119 + k * 11)} 42 ${112 + k * 10} ${f(56 + k * 4)}`),
      `--n:${k}`,
    ),
  ) +
  text(40, 80, '圧縮空気') +
  text(92, 80, 'ラッパ');

/* 8: 遠くの音。空気の吸収は倍音ごとに本来の量を掛けた */
const FAR = 4000,
  sound = (x: number, y: number, r: number): string => {
    const w = 56,
      amp = Array.from({ length: 12 }, (_, i) => {
        const hz = 440 * (i + 1);
        return harm(i + 1, WIDTH, WIDTH) * soften(hz) * dbToAmp(-absorption(hz, AIR0) * r);
      }),
      at = (u: number): number => amp.reduce((s, a, i) => s + a * Math.sin(TAU * (i + 1) * u), 0),
      us = Array.from({ length: 91 }, (_, i) => i / 30),
      top = Math.max(...us.map((u) => Math.abs(at(u))));
    /* 形を比べるので、高さは近くの音の 1/2 にそろえる */
    return path(
      'msr-wv msr-k-draw',
      line(us.map((u): XY => [x + (w * u) / 3, y - ((r ? 10 : 20) * at(u)) / top])),
      ' pathLength="1"',
    );
  },
  far =
    sound(8, 40, 0) +
    sound(88, 40, FAR) +
    arrow('msr-ln', [69, 40], [82, 40], 3.6) +
    text(36, 78, 'そば') +
    text(116, 78, '4 km 先');

export const STEPS: readonly HowStep[] = [
  { h: '羽根が空気を送る', fig: svg(fan), anim: 4, p: '筒の中の羽根が真ん中から空気を吸い込んで外へ押し出します。' },
  {
    h: '穴が重なる',
    fig: svg(meet),
    anim: 4,
    p: '回る筒の穴が外側の筒の穴と重なった瞬間だけ空気が外へ出ます。',
  },
  {
    h: '回数と音の高さ',
    fig: svg(count),
    anim: 4,
    p: '1 秒に空気が出る回数は「穴の数 × 1 秒の回転数」で、多いほど高い音になります。',
  },
  {
    h: '穴の数と音階',
    fig: svg(scale),
    anim: 4,
    p: '同じ速さで回る筒でも穴の数を変えると違う高さの音が出ます。',
  },
  { h: 'ふたで曲を鳴らす', fig: svg(lids), anim: 4, p: 'どの筒も回し続け、鳴らしたい音の筒のふただけを開けます。' },
  {
    h: '手回しの音',
    fig: svg(hand),
    anim: 4,
    p: '手回しサイレンの音は回すにつれて高くなり、手を離すと下がります。',
  },
  {
    h: '霧笛と圧縮空気',
    fig: svg(fog),
    anim: 4,
    p: '霧笛は、圧縮機で作った圧縮空気を筒で断続させてラッパから音を出します。',
  },
  {
    h: '遠くで聞く音',
    fig: svg(far),
    anim: 4,
    p: '高い音ほど空気に吸収されるので遠くでは低い成分が多く残ります。',
  },
];
