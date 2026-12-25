/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .vc-steps にある:
 * vc-h-f コマの地と縁、vc-h-m 山、vc-h-c 車、vc-h-g 区切りの線、vc-h-now 今のブロック、vc-h-from 写し元、vc-h-res 残差、
 * vc-h-i I フレーム、vc-h-ar 矢印、vc-h-d 補助線、vc-h-t 目立たせる文字。
 * 押すと動く部品には vc-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const text = (x: number, y: number, s: string, c = '', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const rect = (c: string, x: number, y: number, w: number, h = w): string =>
  `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="vc-k-in" style="${span(a, a + 6)}">${s}</g>`;
/** 引いていく線 */
const drawn = (c: string, d: string, a: number, b: number): string =>
  path(`${c} vc-h-dr vc-k-dr`, d, ` pathLength="1" style="${span(a, b)}"`);
/** (dx, dy) だけずれた所から動いてくる部品 */
const slide = (s: string, dx: number, dy: number, a: number, b: number): string =>
  `<g class="vc-k-go" style="--vc-x:${dx}px;--vc-y:${dy}px;${span(a, b)}">${s}</g>`;
const move = (x: number, y: number, s: string): string => `<g transform="translate(${x} ${y})">${s}</g>`;

/** 山の前を車が走るコマ（64 × 40）。x は車の左端 */
const car = (x: number): string =>
  path('vc-h-c', `M${x} 31v-5q0 -1.5 1.5 -1.5h2l2.5 -4.5h7l3 4.5h2q2 0 2 2v4.5z`) +
  `<circle class="vc-h-w" cx="${x + 5}" cy="31.5" r="2.4"/><circle class="vc-h-w" cx="${x + 15}" cy="31.5" r="2.4"/>`;
const ground = rect('vc-h-f', 0, 0, 64, 40) + path('vc-h-m', 'M.5 33V25L13 11L22 20L36 6L55 27L63.5 20V33z');
const shot = (x: number, y: number, at: number, k = 1): string =>
  `<g transform="translate(${x} ${y}) scale(${k})">${ground}${car(at)}</g>`;

/* 1: 続けて撮った 2 コマと、その差。差には車だけが残る */
const alike = (): string =>
  text(27, 24, '前のコマ') +
  text(80, 24, '今のコマ') +
  text(133, 24, '差', 'vc-h-t') +
  shot(3, 31, 10, 0.75) +
  shot(56, 31, 20, 0.75) +
  rect('vc-h-f', 109, 31, 48, 30) +
  appear(
    30,
    `<g transform="translate(109 31) scale(.75)">${path('vc-h-res', 'M10 31v-5q0 -1.5 1.5 -1.5h2l2.5 -4.5h7l3 4.5h6l-2 6.5z')}${path('vc-h-res vc-h-res2', 'M30 24.5h8q2 0 2 2v5h-9z')}</g>`,
  ) +
  text(80, 77, '動いた所だけが残る');

/* 2: コマを同じ大きさのブロックに区切る */
const GX = 10,
  GY = 7,
  GK = 1.4;
const cells = (): string => {
  let s = '';
  for (let i = 1; i < 8; i++) s += drawn('vc-h-g', `M${GX + i * 8 * GK} ${GY}v${40 * GK}`, 4 + i * 4, 16 + i * 4);
  for (let i = 1; i < 5; i++) s += drawn('vc-h-g', `M${GX} ${GY + i * 8 * GK}h${64 * GK}`, 24 + i * 4, 36 + i * 4);
  return s;
};
const blocks = (): string =>
  shot(GX, GY, 20, GK) +
  cells() +
  appear(
    56,
    rect('vc-h-now', GX + 24 * GK, GY + 16 * GK, 8 * GK) +
      path('vc-h-d', `M${GX + 32 * GK} ${GY + 20 * GK}H108`) +
      text(112, GY + 20 * GK - 2, '16×16', 'vc-h-t', 'start') +
      text(112, GY + 20 * GK + 9, '画素', 'vc-h-t', 'start'),
  ) +
  text(80, 78, '1 つがマクロブロック');

/* 3: 前のコマの中で囲みを動かし、いちばん似た所で止める */
const seek = (): string =>
  text(38, 14, '前のコマ') +
  text(122, 14, '今のコマ') +
  shot(3, 20, 10, 1.1) +
  shot(87, 20, 20, 1.1) +
  rect('vc-h-now', 87 + 20 * 1.1, 20 + 18 * 1.1, 17.6) +
  `<g class="vc-k-seek" style="${span(5, 60)}">${rect('vc-h-from', 3 + 10 * 1.1, 20 + 18 * 1.1, 17.6)}</g>` +
  text(80, 80, 'いちばん似た所を選ぶ');

/* 4: 写し元までのずれを書く */
const vector = (): string =>
  shot(27, 10, 10, 1.65) +
  rect('vc-h-d', 27 + 34 * 1.65, 10 + 18 * 1.65, 26.4) +
  rect('vc-h-from', 27 + 10 * 1.65, 10 + 18 * 1.65, 26.4) +
  drawn('vc-h-ar', `M${27 + 42 * 1.65} ${10 + 26 * 1.65}H60`, 10, 45) +
  appear(42, path('vc-h-ar', `M65 ${10 + 26 * 1.65 - 5}l-5 5l5 5`)) +
  appear(
    50,
    text(136, 30, '左へ', 'vc-h-t', 'start') +
      text(136, 41, '24', 'vc-h-t', 'start') +
      text(136, 52, '画素', 'vc-h-t', 'start'),
  );

/* 5: 今のブロックから写したブロックを引く */
const CELL = [
  [0.25, 0.3, 0.7, 0.75],
  [0.25, 0.6, 0.75, 0.75],
  [0.55, 0.7, 0.75, 0.5],
  [0.7, 0.75, 0.5, 0.25],
];
const tile = (x: number, c: string, v: (i: number, j: number) => number): string =>
  move(
    x,
    26,
    rect('vc-h-f', 0, 0, 36) +
      CELL.map((r, j) =>
        r
          .map((_, i) => `<rect class="${c}" x="${i * 9}" y="${j * 9}" width="9" height="9" opacity="${v(i, j)}"/>`)
          .join(''),
      ).join(''),
  );
/** 写したブロックが少しだけ違う所 */
const OFF: Readonly<Record<string, number>> = { '1,1': 0.55, '2,0': 0.3, '1,2': 0.4 };
const residual = (): string =>
  text(28, 18, '今のブロック') +
  text(80, 18, '写した所') +
  text(136, 18, '残差', 'vc-h-t') +
  tile(6, 'vc-h-px', (i, j) => CELL[j][i]) +
  slide(
    tile(62, 'vc-h-px', (i, j) => (OFF[`${i},${j}`] ? CELL[j][i] - 0.25 : CELL[j][i])),
    -56,
    0,
    6,
    38,
  ) +
  text(52, 48, '−', 'vc-h-op') +
  text(108, 48, '＝', 'vc-h-op') +
  rect('vc-h-f', 118, 26, 36) +
  appear(
    44,
    tile(118, 'vc-h-rx', (i, j) => OFF[`${i},${j}`] ?? 0),
  ) +
  text(80, 78, '違う分だけを書く');

/* 6: I フレームの後に P フレームが続く */
const KINDS = 'IPPPPIP';
const group = (): string =>
  [...KINDS]
    .map((k, i) => {
      const x = 5 + i * 22,
        big = k === 'I',
        h = big ? 30 : [0, 8, 6, 9, 7, 0, 7][i];
      return appear(
        4 + i * 7,
        rect('vc-h-f', x, 10, 18, 13) +
          text(x + 9, 20, k, big ? 'vc-h-t' : '') +
          (big ? '' : path('vc-h-ar vc-h-thin', `M${x - 4} 16.5h3.5`)) +
          rect(big ? 'vc-h-i' : 'vc-h-rx', x + 3, 60 - h, 12, h),
      );
    })
    .join('') +
  path('vc-h-ax', 'M3 60H157') +
  appear(56, path('vc-h-d', 'M6 66v4H109v-4') + text(57, 81, 'GOP', 'vc-h-t'));

/* 7: B フレームは前後の両方から写す */
const both = (): string =>
  [
    [6, 'I', '前のコマ'],
    [59, 'B', '今のコマ'],
    [112, 'P', '後のコマ'],
  ]
    .map(([x, k, n], i) => {
      const at = Number(x);
      return (
        `<g transform="translate(${at} 22) scale(.66)">${ground}${car(6 + i * 16)}</g>` +
        text(at + 21, 60, String(k), 'vc-h-t') +
        text(at + 21, 72, String(n))
      );
    })
    .join('') +
  drawn('vc-h-ar', 'M27 18Q52 4 74 17', 8, 34) +
  appear(32, path('vc-h-ar', 'M68 11.5L74 17L66.5 18.5')) +
  drawn('vc-h-ar', 'M133 18Q108 4 86 17', 36, 62) +
  appear(59, path('vc-h-ar', 'M92 11.5L86 17L93.5 18.5'));

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '隣のコマと比べる',
    fig: fig('山の前を車が走る 2 つのコマと、その差。差には車のまわりだけが残る図', alike()),
    p: '続けて撮ったコマは大部分が同じで、変わるのは動いた所だけです。',
    anim: 4,
  },
  {
    h: 'ブロックに分ける',
    fig: fig('コマを同じ大きさの正方形に区切り、その 1 つを囲んだ図', blocks()),
    p: 'コマを 16×16 画素のマクロブロックに区切って 1 つずつ書き方を決めます。',
    anim: 4,
  },
  {
    h: '似た所を探す',
    fig: fig('前のコマの中で囲みを動かし、今のブロックに似た所で止める図', seek()),
    p: '今のブロックにいちばん似た所を前のコマの中から探します。',
    anim: 5,
  },
  {
    h: '動きベクトル',
    fig: fig('今のブロックと同じ場所から写し元へ矢印を引き、左へ 24 画素と書いた図', vector()),
    p: '今の位置から写し元までのずれを動きベクトルとして書きます。',
    anim: 4,
  },
  {
    h: '残差を書く',
    fig: fig('今のブロックから写したブロックを引き、違う画素だけが残る図', residual()),
    p: '合わなかった分の残差は JPEG と同じ DCT と量子化で小さくして書きます。',
    anim: 4,
  },
  {
    h: 'I フレームを置く',
    fig: fig('I フレームと P フレームの並びと、それぞれのデータ量。I フレームだけが大きい図', group()),
    p: '1 コマだけで圧縮する I フレームをところどころに置くと、途中からも再生できます。',
    anim: 4.5,
  },
  {
    h: '前後から写す',
    fig: fig('前のコマと後のコマの両方から、間の B フレームへ矢印を引いた図', both()),
    p: '実際の規格には前後のコマから写す B フレームもありますが、このページでは省いています。',
    anim: 4.5,
  },
];
