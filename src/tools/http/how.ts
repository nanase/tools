/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .htp-how にある:
 * htp-h-dv・htp-h-dl 機器の面と線、htp-h-w 通信の線、htp-h-a〜c ファイルごとの塗り、htp-h-off 使えないデータ、htp-h-x 失われたパケットの ×、htp-h-b 強調の文字。
 * 押すと動く部品には htp-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const text = (x: number, y: number, s: string, c = '', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="htp-k-in" style="${span(a, a + 4)}">${s}</g>`;
/** 横に dx だけ離れた所から、a% から b% の間に動いてくる部品 */
const come = (dx: number, a: number, b: number, s: string): string =>
  `<g class="htp-k-go" style="--htp-x:${dx}px;${span(a, b)}">${appear(a, s)}</g>`;

/** ブラウザ。full なら中のページも描く */
const browser = (x: number, y: number, full = false): string =>
  path('htp-h-dv', `M${x} ${y}h30v26h-30z`) +
  path('htp-h-dl', `M${x} ${y + 6}h30M${x + 3} ${y + 3}h.01M${x + 6.5} ${y + 3}h.01`) +
  (full
    ? appear(
        52,
        path('htp-h-b1', `M${x + 4} ${y + 10}h10v11h-10z`) +
          path('htp-h-dl', `M${x + 17} ${y + 11.5}h9M${x + 17} ${y + 15.5}h9M${x + 17} ${y + 19.5}h6`),
      )
    : '');
const server = (x: number, y: number): string =>
  path('htp-h-dv', `M${x} ${y}h18v28h-18z`) +
  path(
    'htp-h-dl',
    `M${x} ${y + 7}h18M${x} ${y + 14}h18M${x} ${y + 21}h18M${x + 4} ${y + 3.5}h2M${x + 4} ${y + 10.5}h2M${x + 4} ${y + 17.5}h2M${x + 4} ${y + 24.5}h2`,
  );
const letter = (x: number, y: number, c = 'htp-h-rq'): string =>
  path(`htp-h-l ${c}`, `M${x - 9} ${y - 6}h18v12h-18zl9 7l9 -7`);
const cross = (x: number, y: number, r = 5): string =>
  path('htp-h-x', `M${x - r} ${y - r}l${2 * r} ${2 * r}M${x + r} ${y - r}l${-2 * r} ${2 * r}`);

/* 1: リクエストがサーバへ向かう */
const ask = (): string =>
  browser(6, 30) +
  server(136, 29) +
  path('htp-h-w', 'M40 46H132') +
  come(-62, 4, 50, letter(118, 46)) +
  text(84, 34, 'GET /animals', 'htp-h-b');
/* 2: レスポンスが戻り、ページになる */
const answer = (): string =>
  browser(6, 30, true) +
  server(136, 29) +
  path('htp-h-w', 'M40 46H132') +
  come(66, 4, 48, letter(54, 46, 'htp-h-ok')) +
  text(88, 34, '200 OK ＋ 本文', 'htp-h-b');

/** ブラウザとサーバの間の矢印。右向きは dir = 1 */
const arrow = (y: number, dir: 1 | -1, s: string, c: string, a: number, dy = 0): string => {
  const x0 = dir > 0 ? 26 : 134,
    x1 = dir > 0 ? 134 : 26,
    k = Math.atan2(dy, x1 - x0),
    head = [2.7, -2.7]
      .map(
        (r) => `L${(x1 + 7 * Math.cos(k + r)).toFixed(1)} ${(y + dy + 7 * Math.sin(k + r)).toFixed(1)}M${x1} ${y + dy}`,
      )
      .join('');
  return appear(a, path(`htp-h-ar ${c}`, `M${x0} ${y}L${x1} ${y + dy}${head}`) + text(80, y + dy / 2 - 5.5, s));
};
const poles = (): string =>
  path('htp-h-dl', 'M22 16V84M138 16V84') + text(22, 11, 'ブラウザ') + text(138, 11, 'サーバ');
/* 3: 転送 */
const redirect = (): string =>
  poles() +
  arrow(30, 1, 'GET /events', 'htp-h-rq', 4) +
  arrow(52, -1, '301 Location: /shows', 'htp-h-mv', 24) +
  arrow(74, 1, 'GET /shows', 'htp-h-rq', 44);
/* 4: 変更の確認 */
const check = (): string =>
  poles() + arrow(36, 1, 'If-None-Match: "top-1"', 'htp-h-rq', 6) + arrow(66, -1, '304（本文なし）', 'htp-h-mv', 34);

/* 5: 接続の準備。1 本の折れ線が 1 往復 */
const setup = (): string => {
  const col = (x: number, name: string, legs: readonly string[], a: number): string =>
    text(x + 28, 11, name, 'htp-h-b') +
    path('htp-h-dl', `M${x} 17V84M${x + 56} 17V84`) +
    legs
      .map((s, i) => {
        const y = 19 + i * 21,
          ask = s === 'リクエスト';
        return appear(
          a + i * 16,
          path(
            `htp-h-ar ${ask ? 'htp-h-ok' : 'htp-h-wt'}`,
            `M${x} ${y}L${x + 56} ${y + 9}${ask ? '' : `L${x} ${y + 18}`}`,
          ) + text(x + 28, y + (ask ? 18 : 12), s, 'htp-h-hl'),
        );
      })
      .join('');
  return col(9, 'HTTP/2', ['TCP', 'TLS', 'リクエスト'], 4) + col(95, 'HTTP/3', ['QUIC', 'リクエスト'], 4);
};

type Box = readonly [slot: number, kind: 'a' | 'b' | 'c' | 'x' | 'off-a' | 'off-b' | 'off-c'];
const boxes = (y: number, list: readonly Box[], a: number, step: number): string =>
  list
    .map(([i, k], n) => {
      const x = 14 + i * 14;
      return appear(
        a + n * step,
        k === 'x'
          ? `<rect class="htp-h-gone" x="${x}" y="${y}" width="12" height="13" rx="2"/>${cross(x + 6, y + 6.5, 3.6)}`
          : `<rect class="${k.startsWith('off') ? `htp-h-off htp-h-${k.slice(4)}` : `htp-h-${k}`}" x="${x}" y="${y}" width="12" height="13" rx="2"/>`,
      );
    })
    .join('');
/* 6: 1 本の接続に並べる */
const multiplex = (): string =>
  text(14, 14, 'HTTP/1.1 の 1 本の接続', '', 'start') +
  boxes(
    19,
    [
      [0, 'a'],
      [1, 'a'],
      [4, 'b'],
      [5, 'b'],
      [8, 'c'],
      [9, 'c'],
    ],
    4,
    9,
  ) +
  text(55, 29, '待つ') +
  text(111, 29, '待つ') +
  text(14, 56, 'HTTP/2 の 1 本の接続', '', 'start') +
  boxes(
    61,
    [
      [0, 'a'],
      [1, 'b'],
      [2, 'c'],
      [3, 'a'],
      [4, 'b'],
      [5, 'c'],
    ],
    4,
    5,
  );
/* 7: 失われたパケット */
const stall = (): string =>
  text(14, 14, 'HTTP/2', '', 'start') +
  boxes(
    19,
    [
      [0, 'a'],
      [1, 'b'],
      [2, 'x'],
      [3, 'off-a'],
      [4, 'off-b'],
      [5, 'off-c'],
      [6, 'off-a'],
      [7, 'off-b'],
      [8, 'off-c'],
    ],
    4,
    6,
  ) +
  text(14, 56, 'HTTP/3', '', 'start') +
  boxes(
    61,
    [
      [0, 'a'],
      [1, 'b'],
      [2, 'x'],
      [3, 'a'],
      [4, 'b'],
      [5, 'off-c'],
      [6, 'a'],
      [7, 'b'],
      [8, 'off-c'],
    ],
    4,
    6,
  );

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: 'リクエストを送る',
    fig: fig('ブラウザからサーバへ GET /animals のリクエストを送る図', ask()),
    p: 'ブラウザは欲しいページの URL とメソッドを書いたリクエストをサーバへ送ります。',
    anim: 4,
  },
  {
    h: 'レスポンスを返す',
    fig: fig('サーバから 200 OK と本文が戻り、ブラウザにページが表示される図', answer()),
    p: 'サーバは処理の結果を表すステータスコードと本文を返し、ブラウザが届いた本文を描画します。',
    anim: 4,
  },
  {
    h: '別の URL へ転送する',
    fig: fig('GET /events に 301 と Location が返り、ブラウザが GET /shows を送る図', redirect()),
    p: 'ページの場所が変わったときは Location に次の URL を書いて返し、ブラウザがその URL にリクエストを送ります。',
    anim: 4.5,
  },
  {
    h: '変更だけを確かめる',
    fig: fig('If-None-Match で ETag を送り、304 が本文なしで戻る図', check()),
    p: 'キャッシュしたデータの ETag を送ると、変更がなければ本文を省いた 304 が返ります。',
    anim: 4,
  },
  {
    h: '接続を準備する',
    fig: fig('最初のリクエストまでに HTTP/2 は TCP と TLS の 2 往復、HTTP/3 は QUIC の 1 往復を使う図', setup()),
    p: '新しい接続では、最初のリクエストまでに HTTP/1.1 と HTTP/2 は 2 往復、HTTP/3 は 1 往復かかります。',
    anim: 4.5,
  },
  {
    h: '1 本の接続を分け合う',
    fig: fig('HTTP/1.1 は 1 ファイルずつ送り、HTTP/2 は 3 つのファイルを混ぜて送る図', multiplex()),
    p: 'HTTP/2 と HTTP/3 は 1 本の接続に複数のファイルを混ぜて送り、前のファイルが終わるのを待ちません。',
    anim: 4.5,
  },
  {
    h: '失われたデータを待つ',
    fig: fig('パケットが 1 個失われると、HTTP/2 は後のすべて、HTTP/3 は同じファイルの分だけが使えなくなる図', stall()),
    p: '再送が届くまで HTTP/2 では後のデータがすべて待ち、HTTP/3 では同じファイルだけが待ちます。',
    anim: 4.5,
  },
];
