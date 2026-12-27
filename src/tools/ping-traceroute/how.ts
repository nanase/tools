/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .pg-how にある:
 * pg-h-w 通信の線、pg-h-dv・pg-h-dl 機器の面と線、pg-h-l 色付きの線、pg-h-f 色付きの塗り、pg-h-c 色付きの文字、pg-h-s 端末の画面。
 * 色は包む g の pg-h-req（行き）・pg-h-exc（時間超過）・pg-h-ok（サーバからの応答）で決める。
 * 押すと動く部品には pg-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type Tone = 'req' | 'exc' | 'ok';
const text = (x: number, y: number, s: string, c = '', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const tone = (t: Tone, s: string): string => `<g class="pg-h-${t}">${s}</g>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="pg-k-in" style="${span(a, a + 4)}">${s}</g>`;
/** 引いていく矢印。線を引き終えてから矢じり（head）を出す */
const drawn = (line: string, a: number, b: number, head = ''): string =>
  path('pg-h-l pg-h-dr pg-k-dr', line, ` pathLength="1" style="${span(a, b)}"`) +
  (head && appear(b - 1, path('pg-h-l', head)));

const pc = (x: number, y: number): string =>
  path('pg-h-dv', `M${x - 9} ${y - 7}h18v12h-18z`) +
  path('pg-h-dl', `M${x - 12} ${y + 8}h24M${x - 5} ${y - 3}l3 2l-3 2M${x} ${y + 1.5}h4`);
/** ルータ。円柱の上の面に、行き来を表す矢印の代わりの × を描く */
const router = (x: number, y: number): string =>
  path('pg-h-dv', `M${x - 11} ${y - 3}v7a11 4.5 0 0 0 22 0v-7`) +
  `<ellipse class="pg-h-dv" cx="${x}" cy="${y - 3}" rx="11" ry="4.5"/>` +
  path('pg-h-dl', `M${x - 5} ${y - 5}l10 4M${x + 5} ${y - 5}l-10 4`);
const server = (x: number, y: number): string =>
  path('pg-h-dv', `M${x - 8} ${y - 12}h16v22h-16z`) +
  path(
    'pg-h-dl',
    `M${x - 8} ${y - 4.7}h16M${x - 8} ${y + 2.6}h16M${x - 4} ${y - 8.3}h3M${x - 4} ${y - 1}h3M${x - 4} ${y + 6.3}h3`,
  );
const mail = (x: number, y: number): string =>
  path('pg-h-f', `M${x - 7} ${y - 5}h14v10h-14z`) + path('pg-h-fl', `M${x - 6} ${y - 4}l6 5l6 -5`);
/** dx だけ手前から進んでくる封筒 */
const fly = (x: number, y: number, dx: number, a: number, b: number, label = ''): string =>
  `<g class="pg-k-go" style="--pg-x:${dx}px;${span(a, b)}">${appear(a, mail(x, y) + (label && text(x, y - 9, label, 'pg-h-c pg-h-b pg-h-mono')))}</g>`;
const burst = (x: number, y: number): string =>
  path(
    'pg-h-l',
    Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4 + Math.PI / 8,
        p = (r: number): string => `${(x + Math.cos(a) * r).toFixed(1)} ${(y + Math.sin(a) * r * 0.8).toFixed(1)}`;
      return `M${p(14)}L${p(18)}`;
    }).join(''),
  );

/* 1: ルータを通るたびに 64 → 63 → 62 */
const counting = (): string =>
  path('pg-h-w', 'M16 56H146') +
  pc(16, 56) +
  router(59, 56) +
  router(102, 56) +
  server(146, 56) +
  tone('req', fly(37, 36, -20, 4, 20, '64') + fly(80, 36, -26, 24, 40, '63') + fly(124, 36, -26, 44, 60, '62'));

/* 2: TTL が 0 になったルータが捨てて、時間超過メッセージを返す */
const expiring = (): string =>
  path('pg-h-w', 'M20 48H124') +
  pc(20, 48) +
  router(124, 48) +
  tone('req', fly(72, 28, -46, 4, 24, 'TTL 1')) +
  tone(
    'exc',
    appear(30, burst(124, 48) + text(124, 22, 'TTL 0', 'pg-h-c pg-h-b pg-h-mono')) +
      fly(72, 65, 46, 40, 62) +
      appear(40, text(72, 81, '時間超過メッセージ', 'pg-h-c')),
  );

/* 3: 横が場所、縦が時間の図で、往復の時間を測る */
const timing = (): string =>
  path('pg-h-w', 'M48 17V80M136 17V80') +
  text(48, 11, 'PC') +
  text(136, 11, 'サーバ') +
  tone('req', drawn('M48 24L133 44', 4, 26, 'M127.4 39.4L133 44L126.2 45.7') + text(95, 26, 'エコー要求', 'pg-h-c')) +
  tone('ok', drawn('M136 50L51 70', 32, 54, 'M56.6 65.4L51 70L57.8 71.7') + text(97, 73, 'エコー応答', 'pg-h-c')) +
  appear(
    58,
    path('pg-h-dl', 'M43 24H37M43 70H37M40 24V70') +
      text(34, 45, '往復の', '', 'end') +
      text(34, 56, '時間', '', 'end'),
  );

/** PC から n 台目までの行きと、そこからの帰り。y は線の高さ */
const probe = (n: number, y: number, a: number, b: number, back: Tone): string => {
  const x = 28 + n * 34,
    m = (a + b) / 2;
  return (
    text(10, y + 4, String(n), 'pg-h-b pg-h-mono') +
    tone('req', drawn(`M28 ${y - 2}H${x - 2}`, a, m)) +
    tone(back, drawn(`M${x - 2} ${y + 3}H29`, m, b, `M33 ${y}L29 ${y + 3}L33 ${y + 6}`))
  );
};
/* 4・5: TTL を 1 ずつ増やすと、応答するルータが 1 台ずつ先へ進む */
const heads = (dots: string): string =>
  text(10, 13, 'TTL') +
  text(34, 13, 'PC') +
  [1, 2, 3].map((n) => router(28 + n * 34, 12)).join('') +
  path('pg-h-dl', dots, ' stroke-dasharray="1 4"');
const first = (): string =>
  heads('M62 20V62') +
  probe(1, 44, 6, 40, 'exc') +
  tone('exc', appear(44, text(67, 49, '192.168.1.1', 'pg-h-c pg-h-mono', 'start')));
const growing = (): string =>
  heads('M62 20V80M96 20V80M130 20V80') +
  probe(1, 32, 4, 20, 'exc') +
  probe(2, 51, 22, 40, 'exc') +
  probe(3, 70, 42, 62, 'exc');

/* 6: サーバに届くと、時間超過とは別のメッセージが返る */
const arriving = (): string =>
  path('pg-h-w', 'M20 46H120') +
  pc(20, 46) +
  router(70, 46) +
  server(120, 46) +
  tone('req', fly(84, 27, -60, 4, 28)) +
  tone(
    'ok',
    appear(34, path('pg-h-l', 'M133 42l8 8M141 42l-8 8') + text(127, 29, '閉じたポート', 'pg-h-c')) +
      fly(70, 65, 40, 42, 62) +
      appear(42, text(70, 81, 'ポート到達不能', 'pg-h-c')),
  );

/* 7: 応答が来ないときの表示 */
const silent = (): string => {
  const C = 'pg-h-st pg-h-mono pg-h-b',
    row = (n: number, y: number, s: string): string => text(20, y, String(n), C) + text(34, y, s, C, 'start');
  return (
    '<rect class="pg-h-s" x="6" y="10" width="148" height="66" rx="5"/>' +
    row(5, 28, '192.0.2.5') +
    text(20, 47, '6', C) +
    [0, 1, 2].map((k) => appear(12 + k * 14, text(37 + k * 13, 48, '*', C))).join('') +
    appear(56, row(7, 66, '203.0.113.1'))
  );
};

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: 'TTL を減らす',
    fig: fig('パケットが PC からサーバへ進み、ルータを通るたびに TTL が 64・63・62 と減る図', counting()),
    p: 'パケットには TTL という数値が付いていて、ルータが中継するたびに 1 減ります。',
    anim: 4.5,
  },
  {
    h: '0 になると破棄する',
    fig: fig('TTL が 1 のパケットがルータに着いて 0 になり、時間超過メッセージが PC へ戻る図', expiring()),
    p: 'TTL が 0 になると、ルータはパケットを破棄して送信元へ「時間超過」というメッセージを送ります。',
    anim: 4.5,
  },
  {
    h: '往復時間を測る',
    fig: fig('PC がエコー要求を送ってからサーバのエコー応答が届くまでの時間を示す図', timing()),
    p: 'ping はエコー要求を送ってからエコー応答が届くまでの時間を測ります。',
    anim: 4.5,
  },
  {
    h: 'TTL を 1 にする',
    fig: fig('TTL が 1 のパケットが 1 台目のルータで折り返し、そのアドレスが分かる図', first()),
    p: 'traceroute は最初に TTL を 1 にして送り、1 台目のルータのアドレスを調べます。',
    anim: 4,
  },
  {
    h: 'TTL を増やす',
    fig: fig('TTL が 1・2・3 のパケットがそれぞれ 1・2・3 台目のルータで折り返す図', growing()),
    p: 'TTL を 1 ずつ増やすと、時間超過メッセージを返すルータが 1 台ずつ先へ進みます。',
    anim: 5,
  },
  {
    h: '到着を判断する',
    fig: fig('パケットがサーバに届き、ポート到達不能メッセージが PC へ戻る図', arriving()),
    p: 'traceroute は使われていないポート（受け口の番号）へ送るので、サーバからは「ポート到達不能」という別のメッセージが返ります。',
    anim: 4.5,
  },
  {
    h: '応答がないとき',
    fig: fig('traceroute の表示。6 番目の行だけがアドレスの代わりにアスタリスク 3 つになっている', silent()),
    p: 'traceroute は待ち時間を過ぎても応答がなければ * を表示して次へ進みます。',
    anim: 4,
  },
];
