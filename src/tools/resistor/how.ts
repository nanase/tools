/**
 * 「しくみ」の工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .rst-how にある:
 * rst-he 電子、rst-ha 原子、rst-hh 熱くなった原子、rst-hf 皮膜、rst-hl 線、rst-hg 目盛りの線、rst-hi 電流、rst-hv 値の線、rst-ht 文字。
 * 押すと動く部品には rst-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { heat, settled, TA } from './model';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="rst-ht${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const dot = (cls: string, [x, y]: XY, r: number, more = ''): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${r}"${more}/>`;
const rect = (cls: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${more}/>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const electron = (p: XY): string => dot('rst-he', p, 4.2) + path('rst-hm', `M${f(p[0] - 2.1)} ${f(p[1])}h4.2`);
/** 左（d = −1）か右（d = 1）を向いた矢印 */
const arrow = (cls: string, x: number, y: number, half: number, d: 1 | -1): string =>
  path(
    cls,
    `M${f(x - half * d)} ${f(y)}H${f(x + half * d)}M${f(x + (half - 4) * d)} ${f(y - 4)}L${f(x + half * d)} ${f(y)}L${f(x + (half - 4) * d)} ${f(y + 4)}`,
  );

/* 1: 電子が原子に当たり、当たった原子が揺れる。電子は 右 → 当たる所 2 つ → 左 と進む */
const ATOMS: readonly XY[] = [0, 1, 2].flatMap((j) =>
  Array.from({ length: 6 - (j % 2) }, (_, i): XY => [20 + i * 22 + (j % 2) * 11, 17 + j * 19]),
);
const HITS: readonly XY[] = [
  [97, 36],
  [42, 17],
];
const collide =
  rect('rst-hf', 6, 5, 138, 62, ' rx="5"') +
  ATOMS.map((p) => dot('rst-ha', p, 5.4)).join('') +
  HITS.map((p, i) => `<g class="rst-k-hit${i + 1}">${dot('rst-hh', p, 5.4)}</g>`).join('') +
  path('rst-hw', 'M138 27L106 31L51 24L14 33') +
  `<g class="rst-k-go">${electron([14, 33])}</g>` +
  arrow('rst-hi', 36, 76, 9, 1) +
  text(64, 79.4, '電流') +
  arrow('rst-hj', 93, 76, 9, -1) +
  text(121, 79.4, '電子');

/* 2: 電圧と電流。抵抗値が 2 倍の線は、傾きが半分になる */
const AX = { x: 30, y: 66, w: 90, h: 54 };
const axes = (y: string, x: string): string =>
  path('rst-hl', `M${AX.x} 7V${AX.y}H${AX.x + AX.w + 8}`) + text(AX.x - 15, 14, y) + text(AX.x + AX.w / 2, 79, x);
const ohm = (k: number, name: string, cls: string): string =>
  path(
    `${cls} rst-k-draw`,
    line([
      [AX.x, AX.y],
      [AX.x + AX.w, AX.y - AX.h * k],
    ]),
    ' pathLength="1"',
  ) +
  dot(`rst-hd`, [AX.x + AX.w, AX.y - AX.h * k], 2.8) +
  text(AX.x + AX.w + 15, AX.y - AX.h * k + 3.4, name);
const law =
  axes('電流', '電圧') +
  path(
    'rst-hg',
    `M${AX.x + AX.w} ${AX.y - AX.h}V${AX.y}M${AX.x} ${AX.y - AX.h}H${AX.x + AX.w}M${AX.x} ${AX.y - AX.h / 2}H${AX.x + AX.w}`,
  ) +
  ohm(1, '<tspan class="rst-hr">R</tspan>', 'rst-hv') +
  ohm(0.5, '2<tspan class="rst-hr">R</tspan>', 'rst-hv rst-hv2');

/* 3: らせん状の溝。上は溝のない皮膜、下は溝を切った皮膜で、電流の通り道を線で描く */
const FILM = { x: 22, w: 106, h: 25 };
/** 皮膜の円筒。左右の端はキャップ */
const tube = (y: number, body: string): string =>
  rect('rst-hf rst-hb', FILM.x, y, FILM.w, FILM.h) +
  body +
  [FILM.x - 9, FILM.x + FILM.w - 1].map((x) => rect('rst-hc', x, y - 2, 10, FILM.h + 4, ' rx="2"')).join('');
const TURN = 15,
  LEAN = 7;
/** 円筒の手前に見える溝。下の端から上の端へ傾く */
const cuts = (y: number): string =>
  Array.from({ length: 6 }, (_, i) => {
    const x = FILM.x + 12 + i * TURN;
    return path(
      'rst-hk rst-k-show',
      line([
        [x, y + FILM.h],
        [x + LEAN, y],
      ]),
    );
  }).join('');
/** 溝の間を進む電流。手前の部分だけを描き、裏へ回る部分は点線にする */
const spiral = (y: number): string => {
  const front: XY[][] = [],
    back: XY[][] = [];
  for (let i = 0; i < 5; i++) {
    const x = FILM.x + 12 + (i + 0.5) * TURN;
    front.push([
      [x, y + FILM.h],
      [x + LEAN, y],
    ]);
    if (i < 4)
      back.push([
        [x + LEAN, y],
        [x + TURN, y + FILM.h],
      ]);
  }
  const mid = y + FILM.h / 2,
    [a, z] = [FILM.x + 12 + 0.5 * TURN, FILM.x + 12 + 4.5 * TURN + LEAN];
  return (
    path('rst-hi rst-hq', back.map(line).join('')) +
    path('rst-hi', front.map(line).join('')) +
    path('rst-hi', `M${FILM.x + 1} ${f(mid)}L${f(a)} ${y + FILM.h}M${f(z)} ${y}L${FILM.x + FILM.w - 1} ${f(mid)}`)
  );
};
const groove =
  tube(9, arrow('rst-hi', FILM.x + FILM.w / 2, 9 + FILM.h / 2, 48, 1)) +
  tube(50, `${cuts(50)}<g class="rst-k-late">${spiral(50)}</g>`);

/* 4: 消費電力と温度。落ち着く温度は電力に比例する */
const SPAN = 75,
  TOP = settled(0.25) - TA;
const warm = (p: number): string =>
  line(
    Array.from(
      { length: 41 },
      (_, i): XY => [AX.x + (i / 40) * AX.w, AX.y - ((heat(TA, p, (i / 40) * SPAN) - TA) / TOP) * (AX.h - 4)],
    ),
  );
const level = (k: number): number => AX.y - k * (AX.h - 4);
const warming =
  axes('温度', '時間') +
  path('rst-hg', `M${AX.x} ${level(1)}H${AX.x + AX.w}M${AX.x} ${level(0.5)}H${AX.x + AX.w}`) +
  path('rst-hv rst-k-draw', warm(0.25), ' pathLength="1"') +
  path('rst-hv rst-hv2 rst-k-draw', warm(0.125), ' pathLength="1"') +
  text(AX.x + AX.w + 15, level(1) + 3.4, '2<tspan class="rst-hr">P</tspan>') +
  text(AX.x + AX.w + 15, level(0.5) + 3.4, '<tspan class="rst-hr">P</tspan>');

/* 5: 分圧。2 つの抵抗器を縦に並べ、右の長方形の高さで電圧の分かれ方を示す */
const DIV = { x: 44, top: 9, bot: 75, mid: 32.5 };
const res = (y: number, h: number, name: string): string =>
  rect('rst-hf rst-hb', DIV.x - 8, y, 16, h, ' rx="2"') + text(DIV.x - 21, y + h / 2 + 3.4, name);
const bar = (y0: number, y1: number, name: string, cls: string): string =>
  rect(`${cls} rst-k-grow`, 92, y0, 17, y1 - y0, ` style="transform-origin:0 ${DIV.bot}px"`) +
  text(127, (y0 + y1) / 2 + 3.4, name);
const sub = (s: string, n: number): string =>
  `<tspan class="rst-hr">${s}</tspan><tspan class="rst-hs" dy="2">${n}</tspan>`;
const divide =
  path(
    'rst-hl',
    `M${DIV.x - 9} ${DIV.top - 3}H${DIV.x + 9}M${DIV.x} ${DIV.top - 3}V${DIV.bot + 3}M${DIV.x - 9} ${DIV.bot + 3}H${DIV.x + 9}`,
  ) +
  res(13, 15, sub('R', 1)) +
  res(39, 30, sub('R', 2)) +
  path('rst-hg', `M${DIV.x + 9} ${DIV.top - 3}H92M${DIV.x} ${DIV.mid}H92M${DIV.x + 9} ${DIV.bot + 3}H92`) +
  dot('rst-hd', [DIV.x, DIV.mid], 2.8) +
  bar(DIV.top - 3, DIV.mid - 2, sub('V', 1), 'rst-h1') +
  bar(DIV.mid, DIV.bot + 3, sub('V', 2), 'rst-h2');

export const HOW: readonly HowStep[] = [
  {
    h: '電子の衝突と発熱',
    fig: svg(collide),
    p: '電子が原子に衝突するたびに、電源から得たエネルギーが原子に伝わって熱になります。',
    anim: 4,
  },
  {
    h: '抵抗値と電流',
    fig: svg(law),
    p: '抵抗器を流れる電流は電圧に比例します。同じ電圧なら、抵抗値が 2 倍になると電流は半分になります。',
    anim: 4,
  },
  {
    h: '溝と抵抗値',
    fig: svg(groove),
    p: '皮膜にらせん状の溝を切ると電流の経路が細く長くなり、抵抗値が大きくなります。',
    anim: 4,
  },
  {
    h: '消費電力と温度',
    fig: svg(warming),
    p: '温度は、発熱と周囲へ逃げる熱がつり合うまで上がります。つり合ったときの温度上昇は消費電力に比例します。',
    anim: 4,
  },
  {
    h: '分圧',
    fig: svg(divide),
    p: '直列の抵抗器には同じ電流が流れるので、それぞれにかかる電圧は抵抗値に比例します。',
    anim: 4,
  },
];
