/**
 * 4 ビット CPU のしくみ: 1 命令の工程の小さな図と 1 句、命令 8 種の早見。部品は CPU の図と同じ（parts.ts）。
 * 押すと動く部品には cpu-k-*（動きの種類）と cpu-kt-*（動く時間帯）を付ける（動きは style.css、決まりは styles/how.css）
 */
import { f1, type Pt } from '@lib/gfx/iso';
import type { HowStep } from '@lib/ui/how';
import { OPS, USES_N, USES_R } from './model';
import { box, bulb, CAL, CREAM, CTL, cell, halo, line, niche, R, range, T, tray } from './parts';

/** 部品をまとめて動かす */
const g = (k: string, s: string): string => `<g class="${k}">${s}</g>`;
/** 机の上の文字（k は動きのクラス） */
const txt = (x: number, y: number, t: string, k = ''): string => T(x, y, t, `cp-ht${k && ` ${k}`}`, 'middle');
/** 矢じり付きの線 */
function arrow(p: readonly Pt[], cls = ''): string {
  const [x1, y1] = p[p.length - 1],
    [x0, y0] = p[p.length - 2],
    a = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI,
    r = (a * Math.PI) / 180,
    q = [...p.slice(0, -1), [x1 - 6 * Math.cos(r), y1 - 6 * Math.sin(r)] as Pt];
  return `<path class="cp-hw${cls}" d="${line(q)}"/><path class="cp-hah${cls}" transform="translate(${x1} ${y1}) rotate(${a.toFixed(0)})" d="M0 0L-8 -5V5Z"/>`;
}

const fig = (s: string): string =>
  `<svg class="cp-mini" viewBox="0 0 160 96" aria-hidden="true"><rect class="cpu-desk-side" y="3" width="160" height="93" rx="5"/><rect class="cpu-desk" width="160" height="93" rx="5"/>${s}</svg>`;
/** 名前を書いた箱。ALU とレジスタ（A で始まる）は計算の色、ほかは命令の色 */
const block = (x: number, y: number, w: number, h: number, t: string, k = ''): string =>
  box(x, y + 4, w - 4, h - 4, 4, 5, t.startsWith('A') ? CAL : CTL) +
  T(x + (w - 4) / 2, y + h / 2 + 6.5, t, `cpu-hl${k && ` ${k}`}`, 'middle');
/** ビット 1 つの棚（中央と幅）。小さい棚では数字を出さない */
const bit = (x: number, y: number, w: number, on: boolean): string => {
  const h = w * 1.2;
  return (
    R(x - w / 2 - 1.4, y - h / 2 - 1.4, w + 2.8, h + 2.8, CTL[0]) +
    niche(x, y, w, h, CTL) +
    `<g${on ? ' class="on"' : ''} style="font-size:${f1(w * 0.72)}px">${cell(x, y, w, h, 'cpu-t-how', w >= 12)}</g>`
  );
};
/** ビットの並び。x は左端の棚の中央 */
const bits = (x: number, y: number, w: number, v: string): string =>
  [...v].map((c, i) => bit(x + i * (w + 1.5), y, w, c === '1')).join('');
const HALO = 'cpu-halo-how';
const ROWS = ['0110', '1001', '0010', '1100', '0111'];

export const HOW: readonly HowStep[] = [
  {
    h: 'フェッチ',
    fig: fig(
      box(55, 9, 50, 76, 5, 6, CTL) +
        ROWS.map((r, i) => bits(63.8, 18 + i * 14.4, 9.6, r)).join('') +
        `<rect class="cp-hrow cpu-k-fade cpu-kt-2" x="56.5" y="39.5" width="47" height="14.5" rx="2"/>` +
        block(6, 34, 36, 24, 'PC 2') +
        g(
          'cpu-k-fade cpu-kt-1',
          arrow(
            [
              [42, 46],
              [56, 46],
            ],
            ' fw',
          ),
        ) +
        g(
          'cpu-k-fade cpu-kt-3',
          arrow(
            [
              [105, 46],
              [120, 46],
            ],
            ' fw',
          ),
        ) +
        box(120, 37, 31, 21, 3, 3, CREAM) +
        T(135.5, 52, '命令', 'cpu-hv cpu-k-fade cpu-kt-3', 'middle'),
    ),
    anim: 4,
    p: 'PC（プログラムカウンタ）の指す ROM の行を読み出し、命令として取り込みます。',
  },
  {
    h: 'デコード',
    fig: fig(
      bits(17, 17, 14, '000') +
        g('cpu-k-fade cpu-kt-1', bit(48, 17, 14, true)) +
        range(8)
          .map((i) => `<path class="cp-hw" d="M54 ${38 + i * 6}H${i === 1 ? 104 : 90}"/>`)
          .join('') +
        `<path class="cp-hw on cpu-k-sel cpu-kt-2" d="M54 44H110"/>` +
        block(8, 34, 48, 50, '種類') +
        txt(132, 49, '加算', 'cpu-k-fade cpu-kt-3'),
    ),
    anim: 4,
    p: '種類の 3 ビットで命令 8 種から 1 つを選び、値の読み出し元と書き込み先を決めます。',
  },
  {
    h: '実行',
    fig: fig(
      `<path class="cp-hbus" d="M8 49H152"/><path class="cp-hw" d="M30 30V49M122 49V64"/><path class="cp-hbus on cpu-k-bus cpu-kt-12" d="M30 49H122"/>` +
        arrow(
          [
            [30, 28],
            [30, 47],
          ],
          ' on',
        ) +
        g(
          'cpu-k-fade cpu-kt-3',
          arrow(
            [
              [122, 49],
              [122, 65],
            ],
            ' on',
          ),
        ) +
        block(9, 8, 42, 22, 'A+B') +
        block(101, 65, 42, 21, 'A') +
        g('cpu-k-tag', `<g transform="translate(75 43) scale(.56)">${tray('7', '0111')}</g>`),
    ),
    anim: 4.5,
    p: '1 クロックにバスで値を 1 つ運び、A+B の結果を A へ書き込みます。',
  },
  {
    h: 'PC を進める',
    fig: fig(
      `<path class="cp-hw dash" d="M27 48V76H129V60"/><path class="cp-hah" transform="translate(129 53) rotate(-90)" d="M0 0L-8 -5V5Z"/>` +
        block(7, 20, 40, 25, 'PC 2') +
        g(
          'cpu-k-fade cpu-kt-12',
          arrow(
            [
              [47, 32],
              [108, 32],
            ],
            ' on',
          ) + txt(76, 25, '+1'),
        ) +
        block(109, 20, 40, 25, 'PC 3', 'cpu-k-up cpu-kt-3') +
        txt(78, 71, 'ジャンプ'),
    ),
    anim: 4,
    p: '通常は PC に 1 を足して次の行へ進み、ジャンプの命令では命令の中の数が示す行へ移ります。',
  },
  {
    h: '桁上げ',
    fig: fig(
      bits(76, 17, 18, '1111') +
        txt(54, 47, '+') +
        bits(76, 42, 18, '0001') +
        '<path class="cp-hg" d="M46 57.5H150"/>' +
        g('cpu-k-fade cpu-kt-12', bits(76, 76, 18, '0000')) +
        `<defs>${halo(HALO)}</defs>${bulb(34, 78, 10, HALO)}` +
        g('cpu-k-fade cpu-kt-3', bulb(34, 78, 10, HALO, '', true)) +
        txt(14, 80, 'C'),
    ),
    anim: 4,
    p: 'レジスタは 4 ビットなので、和が 15 を超えるとあふれた 1 が C に入ります。',
  },
];

/** 早見のビットの絵 */
export const bitSvg = (on: boolean): string =>
  `<svg class="cpu-obv" viewBox="0 0 24 26" aria-hidden="true">${bit(12, 13, 19, on)}</svg>`;

/** 命令 8 種の早見の 1 枚: 種類のビット・A・B と数を使うか・名前・働き */
export const OP_CARDS = OPS.map((o, i) => ({
  bits: [2, 1, 0].map((j) => (i >> j) & 1),
  r: USES_R.includes(o.k),
  n: USES_N.includes(o.k),
  nm: o.nm,
  g: o.g,
}));
