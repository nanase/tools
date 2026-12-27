/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .dn-how にある:
 * dn-h-w 通信の線、dn-h-dv・dn-h-dl 機器の面と線、dn-h-l 色付きの線、dn-h-f 色付きの塗り、dn-h-c 色付きの文字、dn-h-r 残り時間のバーの地。
 * 色は包む g の dn-h-q（問い合わせ）・dn-h-ref（案内）・dn-h-ok（答え）・dn-h-old（古い答え）で決める。
 * 押すと動く部品には dn-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type Tone = 'q' | 'ref' | 'ok' | 'old';
const text = (x: number, y: number, s: string, c = '', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const tone = (t: Tone, s: string): string => `<g class="dn-h-${t}">${s}</g>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="dn-k-in" style="${span(a, a + 4)}">${s}</g>`;
/** 引いていく矢印。線を引き終えてから矢じりを出す */
function arrow(x0: number, y0: number, x1: number, y1: number, a: number, b: number): string {
  const th = Math.atan2(y1 - y0, x1 - x0),
    p = (d: number): string => `${(x1 - 6 * Math.cos(th + d)).toFixed(1)} ${(y1 - 6 * Math.sin(th + d)).toFixed(1)}`;
  return (
    path('dn-h-l dn-h-dr dn-k-dr', `M${x0} ${y0}L${x1} ${y1}`, ` pathLength="1" style="${span(a, b)}"`) +
    appear(b - 1, path('dn-h-l', `M${p(0.6)}L${x1} ${y1}L${p(-0.6)}`))
  );
}

const pc = (x: number, y: number): string =>
  path('dn-h-dv', `M${x - 9} ${y - 7}h18v12h-18z`) + path('dn-h-dl', `M${x - 12} ${y + 8}h24`);
const server = (x: number, y: number): string =>
  path('dn-h-dv', `M${x - 8} ${y - 12}h16v22h-16z`) +
  path(
    'dn-h-dl',
    `M${x - 8} ${y - 4.7}h16M${x - 8} ${y + 2.6}h16M${x - 4} ${y - 8.3}h3M${x - 4} ${y - 1}h3M${x - 4} ${y + 6.3}h3`,
  );
/** 日よけのある店。サイトの置き場所 */
const shop = (x: number, y: number): string =>
  path('dn-h-dv', `M${x - 10} ${y - 4}h20v13h-20z`) +
  path('dn-h-f', `M${x - 13} ${y - 3}l3 -7h20l3 7z`) +
  path('dn-h-dl', `M${x + 1} ${y + 9}v-7h5v7`);
const mail = (x: number, y: number): string =>
  path('dn-h-f', `M${x - 7} ${y - 5}h14v10h-14z`) + path('dn-h-fl', `M${x - 6} ${y - 4}l6 5l6 -5`);
/** dx だけ手前から進んでくる封筒 */
const fly = (x: number, y: number, dx: number, a: number, b: number): string =>
  `<g class="dn-k-go" style="--dn-x:${dx}px;${span(a, b)}">${appear(a, mail(x, y))}</g>`;

/* 1: 家の PC がキャッシュサーバに頼む */
const asking = (): string =>
  path('dn-h-w', 'M24 50H124') +
  pc(24, 50) +
  server(124, 50) +
  text(24, 72, '家の PC') +
  text(118, 72, 'キャッシュサーバ') +
  tone('q', fly(74, 38, -40, 6, 40) + appear(6, text(76, 22, 'www.example.com は？', 'dn-h-c dn-h-b')));

const ROWS = ['ルート', 'com', 'example.com'];
/** キャッシュサーバが i 段目のサーバに聞き、答えを受け取る。lines は答えの文字 */
function round(i: number, t: Tone, lines: string[], [tx, ty]: [number, number]): string {
  const Y = [15, 43, 71];
  return (
    server(20, 43) +
    text(4, 65, 'キャッシュ', '', 'start') +
    text(4, 76, 'サーバ', '', 'start') +
    ROWS.map(
      (s, k) =>
        `<g${k === i ? '' : ' opacity=".4"'}>${path('dn-h-dv', `M91 ${Y[k] - 10}h65v20h-65z`)}${text(123.5, Y[k] + 3.2, s, 'dn-h-b')}</g>`,
    ).join('') +
    tone('q', arrow(32, 40, 88, Y[i] - 3, 4, 26)) +
    tone(
      t,
      arrow(88, Y[i] + 4, 33, 47, 34, 58) +
        appear(58, lines.map((s, k) => text(tx, ty + k * 11, s, 'dn-h-c dn-h-b')).join('')),
    )
  );
}

/** キャッシュの 1 件。残り時間のバーは、いっぱいの長さから f まで減る */
const record = (y: number, who: string, f: number, a: number): string =>
  text(8, y, who, 'dn-h-b', 'start') +
  `<rect class="dn-h-r" x="8" y="${y + 18}" width="144" height="5" rx="2.5"/>` +
  tone(
    'ok',
    appear(
      a,
      text(8, y + 13, 'www.example.com', 'dn-h-mono', 'start') +
        text(152, y + 13, '192.0.2.10', 'dn-h-c dn-h-b dn-h-mono', 'end') +
        `<rect class="dn-h-f dn-k-bar" style="--dn-f:${(1 / f).toFixed(2)};${span(a + 6, 65)}" x="8" y="${y + 18}" width="${144 * f}" height="5" rx="2.5"/>`,
    ),
  );
/* 5: 答えを有効期間の間だけキャッシュする */
const caching = (): string => record(14, 'キャッシュサーバ', 0.7, 4) + record(55, '家の PC', 0.7, 14);

/* 6: 次からはキャッシュサーバがすぐに答える */
const hitting = (): string =>
  pc(20, 42) +
  text(20, 65, '別の家') +
  server(82, 42) +
  text(82, 65, 'キャッシュサーバ') +
  `<g opacity=".4">${[15, 43, 71].map((y) => path('dn-h-dv', `M128 ${y - 7}h28v14h-28z`) + path('dn-h-dl', `M133 ${y}h6`)).join('')}</g>` +
  tone('q', arrow(35, 38, 70, 38, 6, 26)) +
  tone('ok', arrow(70, 46, 36, 46, 34, 56) + appear(36, text(53, 24, '192.0.2.10', 'dn-h-c dn-h-b dn-h-mono')));

/* 7: 引っ越した後も、キャッシュの残る家は前のアドレスへ行く */
const moving = (): string =>
  pc(20, 40) +
  text(22, 62, '古い') +
  text(22, 73, 'キャッシュ') +
  tone('old', shop(136, 20) + text(136, 42, '引っ越し前')) +
  tone('ok', appear(6, shop(136, 62) + text(136, 82, '引っ越し先'))) +
  tone('old', arrow(36, 38, 118, 22, 22, 56) + appear(24, text(74, 16, '192.0.2.10', 'dn-h-c dn-h-b dn-h-mono')));

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: 'キャッシュサーバに問い合わせる',
    fig: fig('家の PC が www.example.com のアドレスをキャッシュサーバに問い合わせる図', asking()),
    p: '家の PC は、自分のキャッシュにアドレスがなければキャッシュサーバ（代わりに調べるサーバ）に問い合わせます。',
    anim: 4,
  },
  {
    h: 'ルートサーバから始める',
    fig: fig(
      'キャッシュサーバがルートサーバに問い合わせ、com のサーバを教わる図',
      round(0, 'ref', ['com の', 'サーバへ'], [70, 60]),
    ),
    p: 'キャッシュサーバは最初にルートサーバに問い合わせて com のサーバ（TLD サーバ）を教わります。',
    anim: 4.5,
  },
  {
    h: '教わった先に問い合わせる',
    fig: fig(
      'キャッシュサーバが com のサーバに問い合わせ、example.com の権威サーバを教わる図',
      round(1, 'ref', ['example.com', 'のサーバへ'], [57, 16]),
    ),
    p: 'com のサーバは example.com を管理する権威サーバのアドレスを教えます。',
    anim: 4.5,
  },
  {
    h: 'アドレスを受け取る',
    fig: fig(
      'キャッシュサーバが example.com の権威サーバに問い合わせ、アドレスを受け取る図',
      round(2, 'ok', ['192.0.2.10'], [62, 24]),
    ),
    p: '権威サーバは www.example.com の IP アドレスを回答します。',
    anim: 4.5,
  },
  {
    h: 'キャッシュする',
    fig: fig('キャッシュサーバと家の PC に同じ回答が残り、残り時間のバーが少しずつ短くなる図', caching()),
    p: 'キャッシュサーバと PC は、有効期間（TTL）が過ぎるまで回答をキャッシュします。',
    anim: 4.5,
  },
  {
    h: 'キャッシュから回答する',
    fig: fig('別の家からの問い合わせに、キャッシュサーバがほかのサーバに問い合わせずに回答する図', hitting()),
    p: '同じ名前の問い合わせがもう一度来ると、キャッシュサーバはほかのサーバに問い合わせずに回答します。',
    anim: 4,
  },
  {
    h: '引っ越しの後',
    fig: fig('サイトが引っ越した後も、古いキャッシュの残る PC が引っ越し前のアドレスへ接続する図', moving()),
    p: 'サイトが引っ越しても、キャッシュが残っている間は引っ越し前のアドレスへ接続します。',
    anim: 4,
  },
];
