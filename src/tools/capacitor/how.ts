/**
 * 「しくみ」の工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .cpc-how にある:
 * cpc-he 電子、cpc-hq 正の電荷、cpc-hp 極板、cpc-hz 絶縁体、cpc-hl 導線、cpc-hg 目盛りの線、cpc-ht 文字。
 * 押すと動く部品には cpc-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="cpc-ht${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string, style = ''): string =>
  `<g class="${cls}"${style && ` style="${style}"`}>${body}</g>`;
const rect = (cls: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${more}/>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
/** 電子と、電子が不足した部分の正の電荷。r は半径 */
const electron = ([x, y]: XY, r = 3.6): string =>
  `<circle class="cpc-he" cx="${f(x)}" cy="${f(y)}" r="${r}"/>${path('cpc-hm', `M${f(x - r / 2)} ${f(y)}h${f(r)}`)}`;
const plus = ([x, y]: XY, r = 3.6): string =>
  `<rect class="cpc-hq" x="${f(x - r)}" y="${f(y - r)}" width="${f(r * 2)}" height="${f(r * 2)}" rx="1.4"/>${path('cpc-hm cpc-hn', `M${f(x - r / 2)} ${f(y)}h${f(r)}M${f(x)} ${f(y - r / 2)}v${f(r)}`)}`;
/** 始まりの位置が (dx, dy) だけずれた部品。move は動き方の class で、to は途中で通る所までの横のずれ */
const from = (dx: number, dy: number, body: string, move = 'cpc-k-from', to = 0): string =>
  g(move, body, `--cpc-x:${f(dx)}px;--cpc-y:${f(dy)}px${to ? `;--cpc-to:${f(to)}px` : ''}`);

/* 1〜2: 向かい合う極板と、下を回る導線 */
const L = 56,
  R = 94,
  TOP = 8,
  H = 38,
  MID = TOP + H / 2,
  BOT = 68;
const wire = (d: string): string => path('cpc-hw', d);
/** 導線。下の x0 から x1 までは部品を置くために空ける */
const loop = (x0: number, x1: number): string =>
  wire(`M${L - 5} ${MID}H16V${BOT}H${x0}M${x1} ${BOT}H134V${MID}H${R + 5}`);
const plates =
  rect('cpc-hz', L + 5, TOP, R - L - 10, H) +
  rect('cpc-hp', L - 5, TOP, 10, H, ' rx="1.5"') +
  rect('cpc-hp', R - 5, TOP, 10, H, ' rx="1.5"');
const AT = [13, 22, 31, 40] as const;
const arrow = (x: number, y: number, d: 1 | -1): string =>
  path('cpc-ha', `M${x - 7 * d} ${y}H${x + 7 * d}M${x + 3 * d} ${y - 4}L${x + 7 * d} ${y}L${x + 3 * d} ${y + 4}`);

/* 1: 充電。電子が左の極板から出て、電源を通って右の極板にたまる */
const charge =
  loop(71, 79) +
  path('cpc-hl', `M71 ${BOT - 10}v20`) +
  path('cpc-hl cpc-hk', `M79 ${BOT - 5}v10`) +
  plates +
  g('cpc-k-show', AT.map((y) => plus([L, y])).join('')) +
  AT.map((y, i) => from(40, MID - y, electron([R, y]), i % 2 ? 'cpc-k-in2' : 'cpc-k-in')).join('') +
  arrow(40, 58, 1) +
  arrow(112, 58, 1) +
  text(75, 55.5, '電源');

/* 2: 放電。右の極板の電子が、電球を通って左の極板へ戻る */
const discharge =
  loop(66, 84) +
  `<circle class="cpc-hb" cx="75" cy="${BOT}" r="9"/><circle class="cpc-hb cpc-k-glow" cx="75" cy="${BOT}" r="9"/>` +
  path('cpc-hl', `M68.6 ${BOT - 6.4}l12.8 12.8M81.4 ${BOT - 6.4}l-12.8 12.8`) +
  plates +
  g('cpc-k-gone', plus([L, 13]) + plus([L, 40])) +
  [22, 31].map((y) => plus([L, y]) + electron([R, y])).join('') +
  [116, 94]
    .map((x, i) => from(R - x, MID - BOT, electron([x, BOT]), i ? 'cpc-k-out' : 'cpc-k-out2', 134 - x))
    .join('') +
  arrow(112, 58, -1) +
  arrow(40, 58, -1);

/* 3: 面積と間隔。同じ電圧でたまる電荷を比べる */
const MIDDLE = 36;
/** 幅 w・間隔 d の極板 2 枚。上が正、下が負 */
const pair = (x: number, w: number, d: number, name: string): string => {
  const n = Math.round(w / 8),
    /* 間隔が狭いときは、同じ面積に 2 列で並べる */
    rows = d < 20 ? 2 : 1,
    th = rows * 6.6 + 1.4,
    plate = (y: number, mark: (p: XY, r: number) => string): string => {
      const dots = Array.from({ length: n * rows }, (_, i): [number, string] => [
        i % n,
        mark([x - w / 2 + 4 + (i % n) * 8, y + 4 + Math.floor(i / n) * 6.6], 2.6),
      ]);
      /* 基準と同じ数の 3 列は最初から置き、広がった分の電荷は後から加える */
      const inner = ([c]: [number, string]): boolean => Math.abs(c - (n - 1) / 2) < 1.6;
      return (
        rect(`cpc-hp${n > 3 ? ' cpc-k-wide' : ''}`, x - w / 2, y, w, th, ` rx="1" style="transform-origin:${x}px 0"`) +
        dots
          .filter(inner)
          .map(([, s]) => s)
          .join('') +
        g(
          'cpc-k-late cpc-k-show',
          dots
            .filter((v) => !inner(v))
            .map(([, s]) => s)
            .join(''),
        )
      );
    },
    move = rows > 1 ? 6 : 0,
    top = plate(MIDDLE - d / 2 - th, plus),
    bottom = plate(MIDDLE + d / 2, electron);
  return (
    rect('cpc-hz', x - w / 2, MIDDLE - d / 2, w, d) +
    (move ? from(0, -move, top) + from(0, move, bottom) : top + bottom) +
    text(x, 80, name)
  );
};
const size = pair(20, 24, 24, '基準') + pair(72, 48, 24, '面積 2 倍') + pair(126, 24, 12, '間隔 1/2');

/* 4: 絶縁体の分子。負の側が正の極板を向いてそろう */
const TURN = [70, -130, 155, -60, 110, -160, 50, 140, -95, -40, 165, 85];
const molecules = TURN.map((a, i) => {
  const x = 46 + (i % 4) * 19.3,
    y = 17 + Math.floor(i / 4) * 21;
  return (
    `<g transform="translate(${f(x)} ${y})">` +
    g('cpc-k-turn', path('cpc-hi', 'M-4.5 0H0') + path('cpc-hj', 'M0 0H4.5'), `--cpc-a:${a}deg`) +
    '</g>'
  );
}).join('');
const insulator =
  rect('cpc-hz', 32, 6, 86, 64) +
  rect('cpc-hp', 20, 6, 12, 64, ' rx="1.5"') +
  rect('cpc-hp', 118, 6, 12, 64, ' rx="1.5"') +
  molecules +
  [14, 26, 38, 50, 62].map((y) => plus([26, y]) + electron([124, y])).join('') +
  text(75, 81, '絶縁体');

/* 5: 時定数。v = E · (1 − e^(−t/τ)) */
const AX = { x: 30, y: 66, h: 50, tau: 30 };
const at = (k: number): XY => [AX.x + k * AX.tau, AX.y - AX.h * (1 - Math.exp(-k))];
const rise = `M${Array.from({ length: 41 }, (_, i) => at((i / 40) * 3.7))
  .map(([x, y]) => `${f(x)} ${f(y)}`)
  .join('L')}`;
const [tx, ty] = at(1);
const time =
  path('cpc-hg', `M${AX.x} ${AX.y - AX.h}H142M${AX.x} ${f(ty)}H${f(tx)}V${AX.y}`) +
  path('cpc-hl', `M${AX.x} 8V${AX.y}H143`) +
  path('cpc-hv cpc-k-draw', rise, ' pathLength="1"') +
  `<circle class="cpc-hd" cx="${f(tx)}" cy="${f(ty)}" r="3"/>` +
  text(15, AX.y - AX.h + 3, '100 %') +
  text(17, ty + 3, '63 %') +
  text(tx, 79, '時定数');

/* 6: 交流。左右の極板に、電子がかわるがわるたまる */
const swap =
  loop(66, 84) +
  `<circle class="cpc-hl" cx="75" cy="${BOT}" r="9"/>` +
  path('cpc-hl', `M69.5 ${BOT}q2.75-7 5.5 0t5.5 0`) +
  plates +
  g('cpc-k-a', AT.map((y) => plus([L, y]) + electron([R, y])).join('')) +
  g('cpc-k-b', AT.map((y) => electron([L, y]) + plus([R, y])).join('')) +
  [30, 120]
    .map((x) =>
      path('cpc-ha', `M${x - 8} 58H${x + 8}M${x - 4} 54L${x - 8} 58L${x - 4} 62M${x + 4} 54L${x + 8} 58L${x + 4} 62`),
    )
    .join('');

export const HOW: readonly HowStep[] = [
  {
    h: '充電',
    fig: svg(charge),
    p: '電源につなぐと電子が一方の極板から他方へ移り、極板の間に電圧が生じます。',
    anim: 4,
  },
  {
    h: '放電',
    fig: svg(discharge),
    p: '充電したコンデンサに電球をつなぐと、電子が元の極板へ戻る間だけ電流が流れます。',
    anim: 4,
  },
  {
    h: '極板の面積と間隔',
    fig: svg(size),
    p: '同じ電圧で蓄えられる電荷の量は、極板の面積に比例し、間隔に反比例します。',
    anim: 4,
  },
  {
    h: '絶縁体の働き',
    fig: svg(insulator),
    p: '分子の向きがそろうなどの分極で極板の間の電界が弱まり、同じ電圧でより多くの電荷を蓄えられます。',
    anim: 4,
  },
  {
    h: '時定数',
    fig: svg(time),
    p: '抵抗を通して 0 V から充電すると、時定数（抵抗と静電容量の積）の時間で電源の電圧の約 63 % に達します。',
    anim: 4,
  },
  {
    h: '交流の電流',
    fig: svg(swap),
    p: '交流では充電と放電を繰り返すので、電子が絶縁体を通り抜けなくても回路に電流が流れ続けます。',
    anim: 4,
  },
];
