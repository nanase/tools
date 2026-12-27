/**
 * 「しくみ」の工程。図は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .trs-how にある:
 * trs-h0〜trs-h4 区間の色（0 が停止）、trs-hr 線路、trs-hc・trs-hd 先行列車と後続列車、trs-hp 信号の柱、
 * trs-ax・trs-cv・trs-pl グラフの軸・曲線・予定の線、trs-lt 遅れの線、trs-pt 点、trs-cover 図の続きを隠す面、trs-tx 文字。
 * 押すと動く部品には trs-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
const rect = (c: string, x: number, y: number, w: number, h: number, r = 0): string =>
  `<rect class="${c}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${r ? ` rx="${r}"` : ''}/>`;
const text = (x: number, y: number, s: string, anchor = 'middle'): string =>
  `<text class="trs-tx" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const group = (c: string, s: string): string => `<g class="${c}">${s}</g>`;

/** 右へ進む列車。x は前頭 */
const train = (cls: string, x: number, y: number, w = 24): string =>
  rect(cls, x - w, y - 5, w, 10, 2.4) + path('trs-hw', `M${f(x - w + 4)} ${f(y - 1.2)}H${f(x - 3)}`);
/** 信号。色は区間の色と同じ番号 */
const post = (x: number, y: number, k: number): string =>
  `${path('trs-hp', `M${f(x)} ${f(y)}v-15`)}<circle class="trs-h${k}" cx="${f(x)}" cy="${f(y - 18)}" r="4.6"/>`;

/* 1: 先行列車が次の区間へ出ると、手前の色が 1 つずつ進む。止まった絵は出た後 */
const CELL = 38;
function sections(): string {
  const y = 58,
    row = (tones: readonly number[]): string =>
      tones
        .map((k, i) => rect(`trs-h${k}`, 4 + i * CELL + 1, y - 7, CELL - 2, 14) + post(4 + i * CELL + 1, y - 8, k))
        .join('');
  return (
    row([4, 3, 2, 0]) +
    group('trs-k-was', row([3, 2, 0, 4])) +
    group('trs-k-lead', train('trs-hc', 152, y)) +
    ['80', '65', '45', '0'].map((v, i) => text(4 + (i + 0.5) * CELL, 78, v)).join('')
  );
}

/* 2: 信号の位置ごとに制限を下げ、停止信号の手前で止まる */
const V = [
  [0, 80],
  [26, 80],
  [44, 65],
  [62, 65],
  [82, 45],
  [98, 45],
  [122, 0],
] as const;
function slowdown(): string {
  const X = (s: number): number => 22 + s,
    Y = (v: number): number => 68 - v * 0.62,
    bar = (k: number, a: number, b: number, v: number): string =>
      rect(`trs-h${k} trs-soft`, X(a), Y(v), b - a, 68 - Y(v));
  return (
    bar(4, 0, 44, 80) +
    bar(3, 44, 82, 65) +
    bar(2, 82, 126, 45) +
    rect('trs-h0', X(126), 52, 8, 16) +
    text(X(22), 62, '80') +
    text(X(63), 62, '65') +
    text(X(95), 62, '45') +
    path('trs-cv', `M${V.map(([s, v]) => `${f(X(s))} ${f(Y(v))}`).join('L')}`) +
    path('trs-ax', `M${X(0)} 8V68H156`) +
    text(88, 80, '位置') +
    `<text class="trs-tx" x="13" y="40" text-anchor="middle" transform="rotate(-90 13 40)">速度</text>` +
    group('trs-k-dot', `<circle class="trs-pt" cx="${X(122)}" cy="${Y(0)}" r="4.4"/>`)
  );
}

/* 3: 1 本目の発車が遅れ、2 本目は駅の手前で止まる。横が時刻、縦が位置 */
function spread(): string {
  const plan = [18, 50, 82].map((x) => path('trs-pl', `M${x} 12L${x + 16} 40H${x + 24}L${x + 40} 68`)).join('');
  return (
    path('trs-ax', 'M14 40H156') +
    plan +
    path('trs-lt', 'M18 12L34 40H66L82 68') +
    path('trs-lt', 'M50 12L62 33H74L78 40H88L104 68') +
    path('trs-lt', 'M82 12L94 33L101 40H110L126 68') +
    path('trs-st0', 'M62 33H74') +
    group('trs-k-cover', rect('trs-cover', 162, 0, 160, 72)) +
    path('trs-ax', 'M14 6V72H156') +
    text(85, 82.5, '時刻') +
    text(12, 43.5, '駅', 'end')
  );
}

/* 4: 上が固定閉そく、下が移動閉そく。どちらも先行列車は同じ所にいる */
function moving(): string {
  const y1 = 28,
    y2 = 66;
  return (
    text(4, 13, '固定', 'start') +
    text(4, 51, '移動', 'start') +
    [4, 42, 80, 118].map((x) => rect(`trs-h${x === 118 ? 0 : x === 80 ? 2 : 4}`, x + 1, y1 - 7, 36, 14)).join('') +
    group('trs-k-near', train('trs-hd', 72, y1)) +
    train('trs-hc', 154, y1) +
    rect('trs-h4', 5, y2 - 7, 89, 14) +
    rect('trs-h2', 94, y2 - 7, 36, 14) +
    rect('trs-h0', 130, y2 - 7, 25, 14) +
    group('trs-k-near', train('trs-hd', 94, y2)) +
    train('trs-hc', 154, y2)
  );
}

/* 5: 先に着いた列車が駅で待ち、対向列車が隣の線路に入る */
function crossing(): string {
  const y = 44;
  return (
    path('trs-hr', `M0 ${y}H34L48 ${y - 11}H112L126 ${y}H160M34 ${y}L48 ${y + 11}H112L126 ${y}`) +
    rect('trs-pf', 54, y - 31, 52, 9, 1) +
    rect('trs-pf', 54, y + 22, 52, 9, 1) +
    text(80, y - 34, '駅') +
    group('trs-k-go', train('trs-hc', 96, y - 11, 32)) +
    group('trs-k-come', group('trs-back', train('trs-hd', 96, y + 11, 32)))
  );
}

const svg = (body: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '区間と信号',
    fig: svg(sections()),
    p: '列車がいる区間の信号は停止を示し、そこから後ろへ離れた信号ほど制限速度が高くなります。',
    anim: 4,
  },
  {
    h: '速度の落とし方',
    fig: svg(slowdown()),
    p: '後続列車は信号に合わせて段階的に速度を落とし、停止信号の手前で止まります。',
    anim: 4,
  },
  {
    h: '遅れの広がり',
    fig: svg(spread()),
    p: '先行列車の発車が遅れると後続列車が駅の手前で止まり、遅れが後ろへ広がります。',
    anim: 5,
  },
  {
    h: '移動閉そく',
    fig: svg(moving()),
    p: '移動閉そくでは先行列車の最後尾を基準に止まる位置を決め、間隔を短くします。',
    anim: 4,
  },
  {
    h: '単線の行き違い',
    fig: svg(crossing()),
    p: '単線では駅の間ごとに走れる向きを 1 つに決め、列車は駅で対向列車の到着を待ちます。',
    anim: 5,
  },
];
