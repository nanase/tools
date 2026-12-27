/**
 * 「しくみ」パネルの工程。図は viewBox 0 0 160 86 の SVG で、線と塗りの class は style.css の .wf-how にある:
 * wf-h-a・wf-h-b・wf-h-c 上り・水平・下りの線、wf-h-w 波形、wf-h-s 薄い正弦波、wf-h-bar 倍音のバー、wf-h-cut 鳴らさない倍音、
 * wf-h-ax 軸、wf-h-lim 上限の線、wf-h-tx 文字。押すと動く部品には wf-k-* を付ける（動きは style.css の keyframes）
 */
import type { HowStep } from '@lib/ui/how';
import { type Form, presetOf } from './form';
import { shapeOf, waveOf, wavePath } from './wave';

const f = (v: number): string => String(Math.round(v * 100) / 100);
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, anchor = 'middle', c = ''): string =>
  `<text class="wf-h-tx${c && ` ${c}`}" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${s}</text>`;
const at = (x: number, y: number, s: string, c = ''): string =>
  `<g transform="translate(${f(x)} ${f(y)})">${c ? `<g class="${c}">${s}</g>` : s}</g>`;
const svg = (label: string, s: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${s}</svg>`;

/** 倍音の振幅（基音が 1） */
const amps = (s: Form): Float64Array => waveOf(s, 220).h;
/** 倍音のバー。大きさは振幅の比で、低いほうから n 本を x0 から間隔 dx で並べる */
const bars = (h: ArrayLike<number>, n: number, x0: number, base: number, dx: number, size: number): string =>
  Array.from({ length: n }, (_, i) => h[i + 1] * size)
    .map((v, i) =>
      v > 0.4 ? `<rect class="wf-h-bar" x="${f(x0 + i * dx)}" y="${f(base - v)}" width="4" height="${f(v)}"/>` : '',
    )
    .join('');

/* 1: 上り・水平・下りの長さで 1 周期の形を決める */
function parts(): string {
  const seg = (k: 'a' | 'b' | 'c', d: string): string => path(`wf-h-${k} wf-k-${k}`, d, ' pathLength="1"');
  return svg(
    '上り・水平・下りの直線でできた 1 周期の波形',
    path('wf-h-ax', 'M8 36H152') +
      path('wf-h-ax', 'M12 14V68M148 14V68') +
      seg('a', 'M12 56L46 16') +
      seg('b', 'M46 16H80M114 56H148') +
      seg('c', 'M80 16L114 56') +
      text(22, 34, '上り', 'middle', 'wf-h-ta') +
      text(63, 30, '水平', 'middle', 'wf-h-tb') +
      text(108, 34, '下り', 'middle', 'wf-h-tc') +
      text(132, 50, '水平', 'middle', 'wf-h-tb') +
      text(80, 80, '1 周期'),
  );
}

/* 2: 基音に倍音を足していくと、矩形波に近づく */
function sums(): string {
  const W = 140,
    n = 140,
    sum = (max: number): string => {
      let d = '';
      for (let i = 0; i <= n; i++) {
        let v = 0;
        for (let k = 1; k <= max; k += 2) v += Math.sin((2 * Math.PI * k * i * 1.5) / n) / k;
        d += `${i ? 'L' : 'M'}${f((i / n) * W)} ${f(34 - v * 26)}`;
      }
      return d;
    };
  return svg(
    '正弦波を重ねて矩形波に近づけた波形',
    at(
      10,
      2,
      path('wf-h-ax', `M0 34H${W}`) +
        path('wf-h-w wf-h-gone wf-k-s1', sum(1)) +
        path('wf-h-w wf-h-gone wf-k-s2', sum(3)) +
        path('wf-h-w wf-h-gone wf-k-s3', sum(7)) +
        path('wf-h-w wf-k-s4', sum(21)),
    ) + text(80, 80, '正弦波を重ねた波形'),
  );
}

/* 3: 角のない波形と飛びのある波形の倍音 */
function brightness(): string {
  const one = (x: number, s: Form, name: string): string =>
    at(x, 5, path('wf-h-w', wavePath(shapeOf(s, 512), 60, 16, 2, s.x ? 0 : 0.5))) +
    path('wf-h-ax', `M${x} 68H${x + 60}`) +
    at(x, 68, bars(amps(s), 8, 1, 0, 7.6, 36), 'wf-k-up') +
    text(x + 34, 42, '倍音') +
    text(x + 30, 80, name);
  return svg(
    '三角波とのこぎり波の倍音の大きさ',
    one(12, presetOf('tri'), '三角波') + one(88, presetOf('saw'), 'のこぎり波'),
  );
}

/* 4: 同じ大きさに聞こえるように、波形ごとに振れ幅を変える。動きは、そろえる前の同じ振れ幅から始める */
function loudness(): string {
  const list = (
      [
        ['sine', '正弦波'],
        ['saw', 'のこぎり波'],
        ['square', '矩形波'],
      ] as const
    ).map(([k, name]) => ({ s: presetOf(k), name, g: waveOf(presetOf(k), 220).table.g })),
    top = list[0].g;
  return svg(
    '振れ幅を変えて聞こえる大きさをそろえた 3 つの波形',
    list
      .map(({ s, name, g }, i) => {
        const x = 8 + i * 52,
          h = (54 * g) / top;
        return (
          path('wf-h-ax', `M${x} 36H${x + 40}`) +
          `<g transform="translate(${x} 36)"><g class="wf-k-gain" style="--wf-k:${f(top / g)}"><g transform="translate(0 ${f(-h / 2)})">` +
          path('wf-h-w', wavePath(shapeOf(s, 512), 40, h, 2, 0)) +
          `</g></g></g>${text(x + 20, 80, name)}`
        );
      })
      .join(''),
  );
}

/* 5: 上限を超える倍音は鳴らさない */
function limit(): string {
  const h = amps(presetOf('saw')),
    LIM = 100.5;
  return svg(
    '表せる高さの上限を超える倍音を除いた図',
    path('wf-h-ax', 'M12 68H150') +
      Array.from({ length: 9 }, (_, i) => {
        const x = 18 + i * 15,
          v = 48 * h[i + 1] ** 0.6,
          cut = x > LIM;
        return `<rect class="${cut ? 'wf-h-bar wf-h-cut wf-k-cut' : 'wf-h-bar'}" x="${x - 3}" y="${f(68 - v)}" width="6" height="${f(v)}"/>`;
      }).join('') +
      path('wf-h-lim', `M${LIM} 18V68`) +
      text(LIM, 12, '上限') +
      text(58, 80, '鳴らす倍音') +
      text(128, 80, '除く倍音'),
  );
}

export const STEPS: readonly HowStep[] = [
  { h: '形を決める', fig: parts(), anim: 4, p: '上り・下り・水平な部分の長さの割合で 1 周期の形を決めます。' },
  {
    h: '形と倍音',
    fig: sums(),
    anim: 4.5,
    p: '繰り返す波形は、基音とその整数倍の周波数の正弦波（倍音）を重ねたものになります。',
  },
  {
    h: '音の明るさ',
    fig: brightness(),
    anim: 4,
    p: '値が急に変わる波形ほど高い倍音が多く、明るい音に聞こえます。',
  },
  {
    h: '大きさをそろえる',
    fig: loudness(),
    anim: 4,
    p: '波形によって聞こえる大きさが違うので、振れ幅を調整して音色だけを比べられるようにします。',
  },
  {
    h: '高い倍音を除く',
    fig: limit(),
    anim: 4,
    p: 'デジタルの音で表せる高さの上限を超える倍音は別の高さの音に変わってしまうので（折り返し）、除いてから鳴らします。',
  },
];
