/**
 * しくみの工程。順は、ゆっくり再生で起きる順にそろえる（番号は words.ts の howNo が返す）。
 * 絵は viewBox 0 0 160 86 の SVG で、cal-h-* が線と塗り、cal-k-* が押すと動く部品（どちらも style.css）
 */
import type { HowStep } from '@lib/ui/how';
import { addDigit } from './machine';
import { LIT, SEGS, segPath } from './seg';
import { bits } from './words';

const svg = (label: string, s: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${s}</svg>`;
const text = (x: number, y: number, s: string, cls = 'cal-h-tx', anchor = 'middle'): string =>
  `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (cls: string, d: string): string => `<path class="${cls}" d="${d}"/>`;
/** 左から順に描く線 */
const draw = (d: string): string => `<path class="cal-h-on cal-k-draw" d="${d}" pathLength="1"/>`;
/** 1 周の t % から現れる部品 */
const show = (t: number, s: string): string => `<g class="cal-k-in" style="--cal-t:${t}%">${s}</g>`;
/** 1 周の t % で消える部品。止まった絵には出ない */
const gone = (t: number, s: string): string => `<g class="cal-k-out" style="--cal-t:${t}%">${s}</g>`;
const lamps = (x: number, y: number, v: number, gap = 13, r = 4): string =>
  [...bits(v)]
    .map((b, i) => `<circle class="${b === '1' ? 'cal-h-lamp' : 'cal-h-off'}" cx="${x + i * gap}" cy="${y}" r="${r}"/>`)
    .join('');

/* 1: D7・D8・D9 の線を順に走査し、押された 9 で入力の線がつながる */
const KX = [34, 70, 106],
  keyAt = (i: number, on: boolean): string =>
    `<rect class="${on ? 'cal-h-hit' : 'cal-h-box'}" x="${KX[i] - 11}" y="32" width="22" height="22" rx="4"/>${text(KX[i], 47, String(7 + i), 'cal-h-s')}`,
  rail = (i: number): string => `M${KX[i]} 17V32`;
const scan = svg(
  '3 本の走査の線を順に調べ、押された 9 のキーを見つける様子',
  path('cal-h-w', `${KX.map((_, i) => rail(i)).join('')}M34 54V68M70 54V68M106 54V68M24 68H150`) +
    KX.map((x, i) => text(x, 12, `D${7 + i}`)).join('') +
    [0, 1, 2].map((i) => keyAt(i, false)).join('') +
    gone(18, path('cal-h-on', rail(0))) +
    show(18, gone(36, path('cal-h-on', rail(1)))) +
    show(36, path('cal-h-on', rail(2)) + keyAt(2, true)) +
    show(48, path('cal-h-on', 'M106 54V68H150')) +
    text(150, 81, 'IC へ', 'cal-h-tx', 'end'),
);

/* 2: 93 を 1 桁ずつ 4 ビットにする */
const bcd = svg(
  '93 の 9 を 1001、3 を 0011 で表した図',
  (
    [
      [9, 38, '8 + 1'],
      [3, 118, '2 + 1'],
    ] as const
  )
    .map(
      ([v, x, sum], i) =>
        text(x, 24, String(v), 'cal-h-n') +
        path('cal-h-w', `M${x} 30V38`) +
        show(15 + i * 22, lamps(x - 19.5, 49, v)) +
        [8, 4, 2, 1].map((w, k) => text(x - 19.5 + k * 13, 65, String(w))).join('') +
        show(23 + i * 22, text(x, 82, sum, 'cal-h-s')),
    )
    .join(''),
);

/* 3: 3 + 5 を 4 つの全加算器で足す */
const FX = [30, 63, 96, 129],
  sum = addDigit(0, 3, 5, 0, false);
const adder = svg(
  '3 と 5 の 4 ビットを 4 つの全加算器で足して 8 にする図',
  text(10, 13, '3', 'cal-h-s', 'start') +
    text(10, 27, '5', 'cal-h-s', 'start') +
    text(10, 80, String(sum.out), 'cal-h-s', 'start') +
    FX.map((x, i) => {
      const k = 3 - i,
        b = (v: number): string => String((v >> k) & 1);
      return (
        text(x + 8, 13, b(3), 'cal-h-s') +
        text(x + 8, 27, b(5), 'cal-h-s') +
        path('cal-h-w', `M${x + 8} 31V38M${x + 8} 58V68`) +
        `<rect class="cal-h-box" x="${x - 3}" y="38" width="22" height="20" rx="3"/>${text(x + 8, 52, '+', 'cal-h-s')}` +
        (sum.c[k + 1] && k < 3
          ? show(12 + k * 13, path('cal-h-on', `M${x - 4} 48H${x - 12}M${x - 8} 44L${x - 12} 48L${x - 8} 52`))
          : '') +
        show(16 + k * 13, text(x + 8, 80, b(sum.raw), 'cal-h-s'))
      );
    }).join(''),
);

/* 4: 9 + 1 の 1010 に 6 を足して、桁上がりを作る */
const row = (y: number, name: string, v: string): string =>
  text(66, y, name, 'cal-h-tx', 'end') + text(134, y, v, 'cal-h-n', 'end');
const fix = svg(
  '9 + 1 の 1010 に 6 を足すと、1 が桁上がりして 0000 が残る図',
  row(20, '9 + 1', '1010') +
    show(18, row(40, '補正 +6', '0110')) +
    path('cal-h-w', 'M72 47H140') +
    show(40, row(65, '', '0000')) +
    show(
      48,
      `<rect class="cal-h-hit" x="76" y="52" width="13" height="17" rx="3"/>${text(82.5, 65, '1', 'cal-h-n cal-h-inv')}`,
    ) +
    show(54, text(92, 81, '桁上がり', 'cal-h-tx', 'end')),
);

/* 5: 8 − 5 を、0101 を反転した 1010 と 1 の足し算にする */
const minus = svg(
  '8 − 5 を、5 の 0101 を反転した 1010 と 1 の足し算で求める図',
  row(17, '8', '1000') +
    gone(26, row(36, '5', '0101')) +
    show(26, row(36, '5 を反転', '1010')) +
    show(38, row(55, '足す 1', '1')) +
    path('cal-h-w', 'M72 61H140') +
    show(52, row(79, '答え 3', '0011')),
);

/* 6: 123 × 45 を 6 回の足し算にする */
const ROWS: [string, string, number][] = [
  ['3 回', '45', 3],
  ['2 回', '450', 2],
  ['1 回', '4500', 1],
];
let nth = 0;
const times = svg(
  '123 × 45 を、45 を 3 回、450 を 2 回、4500 を 1 回足して求める図',
  ROWS.map(([n, v, c], i) => {
    const y = 18 + i * 19;
    return (
      text(6, y, n, 'cal-h-tx', 'start') +
      Array.from({ length: c }, (_, k) =>
        show(
          8 + nth++ * 9,
          `<rect class="cal-h-box" x="${38 + k * 40}" y="${y - 12}" width="36" height="16" rx="3"/>${text(56 + k * 40, y, v, 'cal-h-s')}`,
        ),
      ).join('')
    );
  }).join('') +
    path('cal-h-w', 'M36 64H156') +
    show(62, text(154, 81, '= 5535', 'cal-h-n', 'end')),
);

/* 7: 4 ビットの 5 を 7 セグメントの形にする */
const seg = (x: number, y: number, s: number, ch: string, t: number): string =>
  [...SEGS]
    .map((k) => {
      const d = `M${segPath(k)
          .map(([u, v]) => `${(x + u * s).toFixed(1)} ${(y + v * s).toFixed(1)}`)
          .join('L')}Z`,
        on = LIT[ch].includes(k);
      return path('cal-h-dim', d) + (on ? show(t, path('cal-h-seg', d)) : '');
    })
    .join('');
const light = svg(
  '4 ビットの 0101 を 7 セグメントの 5 の形にする図',
  lamps(12, 40, 5, 12, 4) +
    text(30, 60, '0101', 'cal-h-s') +
    draw('M62 40H88M82 34L88 40L82 46') +
    seg(104, 12, 34, '5', 34),
);

export const STEPS: readonly HowStep[] = [
  {
    h: 'キーを探す',
    fig: scan,
    anim: 4,
    p: '格子状の配線（キーマトリクス）の線 D1〜D9 を順に調べて、押されたキーを見つけます。',
  },
  {
    h: '0 と 1 にする',
    fig: bcd,
    anim: 4,
    p: '数字を 1 桁につき 4 ビットの BCD（二進化十進数）にしてレジスタに入れます。',
  },
  { h: '1 桁ずつ足す', fig: adder, anim: 4, p: '4 つの全加算器を使い回して下の桁から順に足します。' },
  { h: '10 で桁上がりさせる', fig: fix, anim: 4, p: '9 を超えた桁には 6 を足す補正をして 1 を上の桁へ送ります。' },
  {
    h: '引き算も足し算で',
    fig: minus,
    anim: 4.5,
    p: '引く数を反転して 1 を足し、引けない桁は上の桁から 1 を借りて 10 を足します。',
  },
  { h: '繰り返して掛ける', fig: times, anim: 5, p: '掛け算は足し算を、割り算は引き算を位ごとに繰り返します。' },
  {
    h: '数字の形に光らせる',
    fig: light,
    anim: 3.5,
    p: '4 ビットの値に合うセグメントを 1 桁ずつ順に光らせます（ダイナミック点灯）。',
  },
];
