/**
 * しくみの工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .xy-how にある:
 * xy-wd 木、xy-al 金属、xy-sh ばちの柄、xy-hd ばちの頭、xy-ln 線、xy-gh 揺れの幅、xy-wv 音の波、xy-tx 文字。
 * 板は太い線で描き、縦に伸び縮みさせて曲げる（xy-k-* の動き。線の太さは変わらない）
 */
import type { HowStep } from '@lib/ui/how';
import { at, flat, MATS, modesOf } from './bar';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string): string => `<text class="xy-tx" x="${f(x)}" y="${f(y)}">${s}</text>`;
const circle = (cls: string, x: number, y: number, r: number): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${r}"/>`;
const rect = (cls: string, x: number, y: number, w: number, h: number): string =>
  `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/>`;
const g = (cls: string, body: string, style = ''): string =>
  `<g class="${cls}"${style && ` style="${style}"`}>${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;

/** 一様な板の、低い順に 3 つの揺れの形。端の振れを 1 にそろえる */
const SHAPES = modesOf(MATS.wood, 0.3, 0.04, flat(0.02), 3).map(
  ({ w }) =>
    (u: number) =>
      at(w, u) / at(w, 1),
);
/** 揺れの形 k の曲線。h は端の振れ（上が正） */
const curve = (k: number, x: number, y: number, w: number, h: number): XY[] =>
  Array.from({ length: 33 }, (_, i) => {
    const u = -1 + i / 16;
    return [x + (u * w) / 2, y - h * SHAPES[k](u)];
  });
/** 横から見た板。中央が (x, y) で、cls の動きで曲がる */
const bent = (k: number, x: number, y: number, w: number, h: number, cls: string, mat = 'xy-wd'): string => {
  const d = line(curve(k, x, y, w, h));
  return g(cls, path(`${mat} xy-rim`, d) + path(mat, d), `transform-origin:${f(x)}px ${f(y)}px`);
};
/** 揺れの幅 */
const swing = (k: number, x: number, y: number, w: number, h: number): string =>
  path('xy-gh', `${line([...curve(k, x, y, w, h), ...curve(k, x, y, w, -h).reverse()])}Z`);
const wave = (x: number, y: number, w: number, n: number, h: number, fall = 0): string =>
  path(
    'xy-wv xy-k-draw',
    line(
      Array.from({ length: n * 12 + 1 }, (_, i) => {
        const s = i / (n * 12);
        return [x + w * s, y - h * Math.exp(-fall * s) * Math.sin((i / 6) * Math.PI)];
      }),
    ),
    ' pathLength="1"',
  );
const mallet = (x: number, y: number, r = 6, cls = 'xy-hd'): string =>
  path(
    'xy-sh',
    line([
      [x, y],
      [x + 34, y - 17],
    ]),
  ) + circle(cls, x, y, r);

/* 1: 叩くと弓なりに曲がる */
const hit =
  swing(0, 75, 54, 124, 14) +
  bent(0, 75, 54, 124, 14, 'xy-k-ring') +
  g('xy-k-hit', mallet(75, 26)) +
  text(112, 81, '板');

/* 2: 細かさの違う 3 つの揺れ */
const modes = ['1 つ目', '2 つ目', '3 つ目']
  .map((s, k) => text(20, 18 + k * 27, s) + bent(k, 92, 15 + k * 27, 96, 8, `xy-k-m${k}`))
  .join('');

/* 3: 揺れの中で動かない所を支える */
const nodesAt = [75 - 0.552 * 62, 75 + 0.552 * 62];
const hold =
  swing(0, 75, 40, 124, 14) +
  bent(0, 75, 40, 124, 14, 'xy-k-sway') +
  nodesAt
    .map(
      (x) =>
        circle('xy-pt', x, 40, 2.6) + path('xy-ln', `M${f(x)} 47V62M${f(x - 6)} 62H${f(x + 6)}`) + text(x, 75, '節'),
    )
    .join('');

/* 4: 長さと高さ */
const lengths =
  rect('xy-wd2', 8, 22, 76, 9) +
  rect('xy-wd2', 8, 56, 38, 9) +
  wave(94, 26.5, 48, 2, 8) +
  wave(94, 60.5, 48, 8, 8) +
  text(46, 16, '長さ 1') +
  text(27, 50, '長さ 1/2') +
  text(118, 82, '4 倍の速さ');

/* 5: 裏を削る */
const under = (y: number, d: number): string =>
  `M12 ${y}H138V${y + 13}H122C112 ${y + 13} 108 ${y + 13 - d} 92 ${y + 13 - d}H58C42 ${y + 13 - d} 38 ${y + 13} 28 ${y + 13}H12Z`;
const cut =
  path('xy-wd2', under(16, 0)) +
  text(75, 11, '削る前') +
  text(75, 40, '1 : 2.6 : 4.8') +
  g('xy-k-shave', path('xy-chip', under(56, 0))) +
  path('xy-wd2', under(56, 8.5)) +
  text(75, 53, '削った後') +
  text(75, 80, '1 : 4 : 10');

/* 6: 共鳴管 */
const pipe =
  bent(0, 75, 16, 110, 7, 'xy-k-sway') +
  rect('xy-air', 60, 30, 30, 48) +
  [38, 50, 62]
    .map((y, i) =>
      path(
        'xy-ar xy-k-air',
        `M75 ${y + 5}V${y - 5}M72 ${y - 2}L75 ${y - 5}L78 ${y - 2}`,
        ` style="opacity:${1 - i * 0.3}"`,
      ),
    )
    .join('') +
  path('xy-pipe', 'M60 30V78H90V30') +
  [14, 22, 30]
    .map((r) =>
      path(
        'xy-wv xy-k-out',
        `M${f(96 + r * 0.7)} ${f(34 - r * 0.7)}A${r} ${r} 0 0 1 ${f(96 + r * 0.7)} ${f(34 + r * 0.7)}`,
        ` style="--n:${(r - 14) / 8}"`,
      ),
    )
    .join('') +
  text(38, 62, '共鳴管');

/* 7: 余韻の長さ */
const decay =
  rect('xy-wd2', 6, 19, 30, 8) +
  rect('xy-al', 6, 56, 30, 8) +
  wave(46, 23, 96, 14, 14, 6) +
  wave(46, 60, 96, 14, 14, 1) +
  text(21, 40, '木') +
  text(21, 77, '金属');

/* 8: ばちの硬さ */
const bump = (x: number, w: number): string =>
  path(
    'xy-wv xy-k-draw',
    `M${x - 24} 72H${f(x - w)}C${f(x - w * 0.5)} 72 ${f(x - w * 0.4)} 50 ${x} 50S${f(x + w * 0.5)} 72 ${f(x + w)} 72H${x + 24}`,
    ' pathLength="1"',
  );
const hard =
  rect('xy-wd2', 8, 36, 60, 8) +
  rect('xy-wd2', 82, 36, 60, 8) +
  g('xy-k-hit', mallet(32, 29, 7, 'xy-yarn')) +
  g('xy-k-hit', mallet(106, 30, 6)) +
  bump(38, 20) +
  bump(112, 7) +
  text(14, 14, '毛糸') +
  text(92, 14, '硬い球') +
  text(38, 82, '長く触れる') +
  text(112, 82, '短く触れる');

export const STEPS: readonly HowStep[] = [
  {
    h: '叩くと板が曲がる',
    fig: svg(hit),
    p: '板はばちに叩かれて弓なりに曲がり、元の形に戻ろうとして細かく揺れ続けます。',
    anim: true,
  },
  {
    h: 'いくつもの揺れが重なる',
    fig: svg(modes),
    p: '1 枚の板には細かさの違う揺れ方がいくつもあり、細かいものほど速く揺れて高い音になります。',
    anim: true,
  },
  {
    h: '動かない所で支える',
    fig: svg(hold),
    p: '揺れの中に動かない「節」が 2 つあり、そこにひもを通すと揺れを止めずに支えられます。',
    anim: true,
  },
  {
    h: '短い板ほど音が高い',
    fig: svg(lengths),
    p: '同じ厚さなら長さが半分の板は約 4 倍の速さで揺れ、2 オクターブ高い音になります。',
    anim: true,
  },
  {
    h: '裏を削って音を合わせる',
    fig: svg(cut),
    p: '裏の中央を薄くすると 1 つ目の揺れが特に遅くなり、速い揺れとの音の高さの比を調律できます。',
    anim: true,
  },
  {
    h: '管が音を大きくする',
    fig: svg(pipe),
    p: '板の下の管では、中の空気が 1 つ目の揺れと同じ速さで揺れ、その音だけを大きくします。',
    anim: true,
  },
  {
    h: '材料で余韻が変わる',
    fig: svg(decay),
    p: '木は揺れを熱に変えやすく音がすぐ消えます。金属は揺れが熱になりにくく長く響きます。',
    anim: true,
  },
  {
    h: '硬いばちは明るく鳴る',
    fig: svg(hard),
    p: '硬いばちは板に触れる時間が短く、細かい揺れまで起こすので明るい音になります。',
    anim: true,
  },
];
