/**
 * 「しくみ」の工程。絵は viewBox 0 0 160 86 の SVG で、線と塗りの class は style.css の .cas-how にある:
 * cas-h-film フィルム、cas-h-coat 磁性の層、cas-h-r・cas-h-l 右向き・左向きの磁気、cas-h-core 芯、cas-h-coil コイル、
 * cas-h-orig 元の音、cas-h-tape テープの音、cas-h-gd 目安の線、cas-h-tx 文字。
 * 押すと動く部品には cas-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { curveOf, magnet } from './magnet';

const TAU = 2 * Math.PI;
const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const rect = (c: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${c}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${more}/>`;
const ring = (c: string, x: number, y: number, r: number): string =>
  `<circle class="${c}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const text = (x: number, y: number, s: string, c = ''): string =>
  `<text class="cas-h-tx${c && ` ${c}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (c: string, body: string): string => `<g class="${c}">${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${body}</svg>`;
/** x〜x + w・y〜y + h の外を切り取る */
const crop = (x: number, y: number, w: number, h: number, body: string): string =>
  `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">${body}</svg>`;
/** 筆で引くように現れる線 */
const drawn = (c: string, d: string): string => path(`${c} cas-k-draw`, d, ' pathLength="1"');
const curve = (x0: number, x1: number, y: (u: number) => number): string =>
  `M${Array.from({ length: 81 }, (_, i) => `${f(x0 + ((x1 - x0) * i) / 80)} ${f(y(i / 80))}`).join('L')}`;

/** 磁気の向きが交互に変わる縞。arrows なら矢印を付ける */
function stripes(x0: number, x1: number, w: number, y: number, h: number, arrows = false): string {
  let s = '';
  for (let x = x0, i = 0; x < x1; x += w, i++) {
    const way = i % 2 ? 1 : -1,
      m = x + w / 2,
      a = Math.min(5, w * 0.34) * way;
    s += rect(way > 0 ? 'cas-h-r' : 'cas-h-l', x, y, w + 0.2, h);
    if (arrows)
      s += path(
        'cas-h-ar',
        `M${f(m - a)} ${f(y + h / 2)}H${f(m + a)}M${f(m + a - way * 2)} ${f(y + h / 2 - 2)}l${way * 2} 2l${-way * 2} 2`,
      );
  }
  return s;
}
/** ヘッド。先の真ん中が (x, y) */
function head(x: number, y: number): string {
  const side = (s: 1 | -1): string =>
    path(
      'cas-h-core',
      `M${x + s * 1.2} ${y}L${x + s * 13} ${y + 1}Q${x + s * 20} ${y + 3} ${x + s * 20} ${y + 13}V${y + 36}H${x}V${y + 28}H${x + s * 11}V${y + 13}L${x + s * 1.2} ${y + 5}Z`,
    );
  return (
    side(-1) +
    side(1) +
    Array.from({ length: 5 }, (_, i) => rect('cas-h-coil', x - 9 + i * 3.6, y + 25, 3, 13, ' rx="1.4"')).join('')
  );
}

/* 1: すき間からもれる磁気が、通ったテープの粉をそろえる */
const record = svg(
  rect('cas-h-film', 0, 14, 160, 9) +
    rect('cas-h-coat', 0, 23, 160, 10) +
    crop(80, 23, 80, 10, g('cas-k-tape', stripes(80, 170, 16, 23, 10, true))) +
    head(80, 35) +
    path('cas-h-leak', 'M73 35Q80 20 87 35') +
    text(4, 10, 'テープ') +
    path('cas-h-gd', 'M118 8H150M146 5l4 3l-4 3') +
    text(108, 66, 'コイル') +
    path('cas-h-gd', 'M106 63H92'),
);

/* 2: バイアスの有無で残る小さな音。本物と同じ計算の曲線 */
const taped = (bias: number, y: number): string => {
  const c = curveOf(bias),
    k = 0.6,
    top = magnet(k, curveOf(100));
  return curve(58, 154, (u) => y - (15 * magnet(k * Math.sin(TAU * 2 * u), c)) / top);
};
const tone = (y: number): string => curve(58, 154, (u) => y - 15 * Math.sin(TAU * 2 * u));
const bias = svg(
  path('cas-h-orig', tone(22)) +
    drawn('cas-h-tape', taped(0, 22)) +
    path('cas-h-orig', tone(64)) +
    drawn('cas-h-tape', taped(100, 64)) +
    text(4, 20, 'バイアス') +
    text(4, 31, 'なし') +
    text(4, 62, 'バイアス') +
    text(4, 73, 'あり'),
);

/* 3: 大きすぎる音は上限で頭打ちになる */
const loud = (u: number): number => Math.sin(TAU * 2 * u);
const limit = svg(
  path('cas-h-top', 'M6 21H154M6 65H154') +
    path(
      'cas-h-orig',
      curve(6, 154, (u) => 43 - 37 * loud(u)),
    ) +
    drawn(
      'cas-h-tape',
      curve(6, 154, (u) => 43 - (21.5 * magnet(9 * loud(u), curveOf(100))) / magnet(9, curveOf(100))),
    ) +
    text(61, 17, '上限', 'cas-h-hot cas-h-mid'),
);

/* 4: 縞が細かいと、いくつもの縞がすき間に一緒に入る */
const look = (y: number, w: number): string =>
  rect('cas-h-coat', 46, y, 110, 26) +
  crop(46, y, 110, 26, g('cas-k-slide', stripes(-14, 160, w, y, 26))) +
  rect('cas-h-slit', 96, y - 3, 10, 32);
const fine = svg(
  look(16, 26) + look(55, 5) + text(4, 32, '低い音') + text(4, 71, '高い音') + text(101, 9, 'すき間', 'cas-h-mid'),
);

/* 5: キャプスタンとローラーがテープをはさんで送る */
const spin = (c: string, x: number, y: number, r: number, arms: number): string =>
  g(
    c,
    Array.from({ length: arms }, (_, i) => {
      const a = (TAU * i) / arms;
      return `M${f(x + r * 0.25 * Math.cos(a))} ${f(y + r * 0.25 * Math.sin(a))}L${f(x + r * 0.8 * Math.cos(a))} ${f(y + r * 0.8 * Math.sin(a))}`;
    })
      .map((d) => path('cas-h-ln', d))
      .join(''),
  );
const feed = svg(
  crop(0, 27, 160, 8, g('cas-k-tape', stripes(-60, 236, 16, 27, 8))) +
    ring('cas-h-shaft', 80, 18, 9) +
    spin('cas-k-spin', 80, 18, 9, 1) +
    ring('cas-h-rub', 80, 59, 24) +
    spin('cas-k-roll', 80, 59, 24, 3) +
    text(94, 14, 'キャプスタン') +
    text(108, 66, 'ピンチローラー') +
    path('cas-h-gd', 'M10 14H42M38 11l4 3l-4 3'),
);

/* 6: 重なった層へ、強い磁気が少し移る */
const ply = (y: number, body: string): string =>
  rect('cas-h-film', 6, y, 148, 8) + rect('cas-h-coat', 6, y + 8, 148, 10) + body;
const wound = svg(
  ply(8, crop(6, 16, 148, 10, `<g opacity=".38">${g('cas-k-show', stripes(56, 104, 12, 16, 10))}</g>`)) +
    ply(32, stripes(56, 104, 12, 40, 10, true)) +
    ply(56, crop(6, 64, 148, 10, `<g opacity=".38">${g('cas-k-show', stripes(56, 104, 12, 64, 10))}</g>`)) +
    path('cas-h-gd', 'M80 38V29M77 32l3 -3l3 3M80 52V61M77 58l3 3l3 -3'),
);

export const STEPS: readonly HowStep[] = [
  {
    h: '音を磁気で残す',
    fig: record,
    anim: 4,
    p: '音の電流をコイルに流すと、ヘッドのすき間から磁気がもれ、テープに塗った磁性体の粒の磁気がそろいます。',
  },
  {
    h: 'バイアス',
    fig: bias,
    anim: 4,
    p: '弱い磁気だけでは磁性体の粒の磁気の向きが変わりません。聞こえないほど高い周波数の電流を混ぜると、小さい音も残ります。',
  },
  {
    h: '磁気の上限',
    fig: limit,
    anim: 4,
    p: '粒の磁気がすべて同じ向きにそろうと、磁気はそれ以上強くなりません。大きすぎる音は上限で頭打ちになり、歪みます。',
  },
  {
    h: '細かい磁気の縞',
    fig: fine,
    anim: 4,
    p: '高い音ほど磁気の縞が細かくなります。向きの違う縞がすき間に一緒に入ると、打ち消し合って読めません。',
  },
  {
    h: 'テープを送る速さ',
    fig: feed,
    anim: 4,
    p: '細い軸のキャプスタンとゴムのピンチローラーがテープをはさんで送ります。送る速さが揺れると音の高さも揺れます。',
  },
  {
    h: '隣の層へ移る磁気',
    fig: wound,
    anim: 4,
    p: '巻いたテープは薄いフィルムをはさんで重なります。強い磁気は隣の層にも移り、かすかな音として残ります。',
  },
];
