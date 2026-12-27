/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .tcp-how にある:
 * tcp-h-w 回線、tcp-h-dv・tcp-h-dl 機器の面と線、tcp-h-f パケットの塗り、tcp-h-n パケットの中の字、tcp-h-x 消えた所の ×、tcp-h-e 届かない確認、
 * tcp-h-l 送れる数の線、tcp-h-g 目盛りの線。
 * 押すと動く部品には tcp-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const text = (x: number, y: number, s: string, c = '', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="tcp-k-in" style="${span(a, a + 4)}">${s}</g>`;
/** (dx, dy) だけ離れた所から、a% から b% の間に動いてくる部品 */
const come = (dx: number, dy: number, a: number, b: number, s: string): string =>
  `<g class="tcp-k-go" style="--tcp-x:${dx}px;--tcp-y:${dy}px;${span(a, b)}">${appear(a, s)}</g>`;

const pc = (x: number, y: number): string =>
  path('tcp-h-dv', `M${x - 9} ${y - 8}h18v12h-18z`) + path('tcp-h-dl', `M${x - 12} ${y + 7}h24`);
const server = (x: number, y: number): string =>
  path('tcp-h-dv', `M${x - 8} ${y - 12}h16v22h-16z`) +
  path(
    'tcp-h-dl',
    `M${x - 8} ${y - 4.7}h16M${x - 8} ${y + 2.6}h16M${x - 4} ${y - 8.3}h3M${x - 4} ${y - 1}h3M${x - 4} ${y + 6.3}h3`,
  );
/** パケット。中心が (x, y) で、n はその番号 */
const box = (x: number, y: number, n: number | '' = ''): string =>
  `<rect class="tcp-h-f" x="${x - 6}" y="${y - 6}" width="12" height="12" rx="2"/>${n && text(x, y + 3.6, String(n), 'tcp-h-n')}`;
/** 届いたという確認 */
const ok = (x: number, y: number): string =>
  `<circle class="tcp-h-f" cx="${x}" cy="${y}" r="6"/>${path('tcp-h-v', `M${x - 2.8} ${y + 0.2}l2 2.2l3.6 -4.2`)}`;
const cross = (x: number, y: number, r = 5): string =>
  path('tcp-h-x', `M${x - r} ${y - r}l${2 * r} ${2 * r}M${x + r} ${y - r}l${-2 * r} ${2 * r}`);
const ends = (y: number): string => path('tcp-h-w', `M28 ${y}H134`) + pc(16, y) + server(144, y);

/* 1: パケットが届くと確認が戻る */
const answer = (): string =>
  ends(43) +
  come(-78, 0, 4, 28, box(118, 27)) +
  come(78, 0, 34, 60, ok(40, 59)) +
  text(80, 24, 'パケット') +
  text(80, 63, '確認応答');

/* 2: 確認が戻る前に、決めた数だけ続けて送る */
const burst = (): string =>
  ends(54) +
  [0, 1, 2, 3].map((i) => come(-(78 - i * 24), 0, 4 + i * 10, 28 + i * 10, box(118 - i * 24, 38))).join('') +
  path('tcp-h-dl', 'M40 25v-5H124v5') +
  text(82, 15, '送れる数 4 個', 'tcp-h-b');

/* 3: 1 往復ごとに 1 個ずつ増える */
const growing = (): string =>
  [4, 5, 6]
    .map((n, r) => {
      const y = 18 + r * 25,
        a = 4 + r * 20;
      return appear(
        a,
        text(6, y + 3.4, `${r + 1} 往復目`, '', 'start') +
          Array.from({ length: n }, (_, i) =>
            r && i === n - 1 ? come(0, -10, a + 6, a + 14, box(58 + i * 17, y)) : box(58 + i * 17, y),
          ).join(''),
      );
    })
    .join('');

/** 太い回線と細い回線。境目にルータを置き、手前に並べる所を描く */
const neck = (): string =>
  path('tcp-h-w', 'M106 45H154') +
  path('tcp-h-wide', 'M6 45H34') +
  path('tcp-h-dv', 'M36 34v20h64v-20') +
  text(68, 69, '待ち行列') +
  text(130, 35, '細い回線');
const slotX = (i: number): number => 91 - i * 15;
/* 4: 細い回線の手前に並ぶ */
const lining = (): string =>
  neck() +
  come(-34, 0, 4, 40, box(136, 45)) +
  [0, 1, 2].map((i) => come(-(slotX(i) - 12), 0, 8 + i * 14, 24 + i * 14, box(slotX(i), 45))).join('');

/* 5: 並びきれないパケットが消える */
const spilling = (): string =>
  neck() +
  [0, 1, 2, 3].map((i) => box(slotX(i), 45)).join('') +
  box(130, 45) +
  come(-10, 32, 6, 34, box(24, 13)) +
  appear(38, cross(24, 13, 8) + text(38, 17, '並びきれない', '', 'start'));

/* 6: 3 番だけ確認が抜け、後の 3 個の確認が届く */
const missing = (): string =>
  text(6, 24, '送る', '', 'start') +
  text(6, 50, 'ACK', '', 'start') +
  [1, 2, 3, 4, 5, 6].map((n) => box(24 + n * 20, 20, n)).join('') +
  [1, 2, 4, 5, 6].map((n, i) => appear(6 + i * 8, ok(24 + n * 20, 46))).join('') +
  cross(84, 20, 7) +
  '<circle class="tcp-h-e" cx="84" cy="46" r="5.5"/>' +
  come(-40, 0, 52, 66, box(84, 73, 3)) +
  text(72, 77, '再送', '', 'end');

/* 7: のこぎりの形に増減する */
const sawing = (): string =>
  path('tcp-h-g', 'M12 18V72H154') +
  text(8, 12, '送れる数', '', 'start') +
  text(152, 83, '時間', '', 'end') +
  path('tcp-h-l tcp-k-dr', 'M14 66L48 30V51L90 30V51L132 30V51L150 42', ` pathLength="1" style="${span(4, 64)}"`) +
  [48, 90, 132].map((x, i) => appear(18 + i * 18, cross(x - 8, 34, 3.4))).join('');

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '確認応答を返す',
    fig: fig('パケットがサーバに届き、確認応答が送り手へ戻る図', answer()),
    p: 'データはパケットという小さなまとまりに分けて送ります。受け取った相手は「届いた」という確認応答（ACK）を返します。',
    anim: 4,
  },
  {
    h: '続けて送る',
    fig: fig('確認応答が戻る前に 4 個のパケットを続けて送る図', burst()),
    p: '送り手は確認応答を待たずに、決まった数までパケットを続けて送ります。この送れる数を輻輳ウィンドウと呼びます。輻輳は回線の混雑のことです。',
    anim: 4.5,
  },
  {
    h: '少しずつ増やす',
    fig: fig('続けて送るパケットが 1 往復ごとに 4・5・6 個と増える図', growing()),
    p: '確認応答が戻り続ける間は送れる数を増やします。Reno では 1 往復ごとに 1 個ずつです。',
    anim: 4.5,
  },
  {
    h: '回線の手前に並ぶ',
    fig: fig('細い回線の手前の待ち行列にパケットが 3 個並ぶ図', lining()),
    p: '細い回線へ一度に送り出せないパケットは手前のルータで順番を待ちます。待つ分だけ往復時間が延びます。',
    anim: 4.5,
  },
  {
    h: 'あふれて破棄される',
    fig: fig('待ち行列がいっぱいで、次に着いたパケットが破棄される図', spilling()),
    p: '待ち行列がいっぱいのときに着いたパケットは破棄されます。ルータは送り手に知らせません。',
    anim: 4,
  },
  {
    h: 'パケットの損失に気づく',
    fig: fig('3 番のパケットの確認応答だけがなく、後の 3 個の確認応答が届いたので 3 番を再送する図', missing()),
    p: '後から送った 3 個の確認応答が届いても前のパケットの確認応答がなければ、失われたと判断して再送します。',
    anim: 4.5,
  },
  {
    h: '送れる数を減らす',
    fig: fig('送れる数がゆっくり増え、パケットを失うたびに減ることを繰り返す折れ線', sawing()),
    p: '損失に気づくと送れる数を減らし、また少しずつ増やします。Reno は半分に減らします。',
    anim: 5,
  },
];
