/** しくみの図。音の場所は scales.ts の値から描く。横は 1 オクターブの高さ */
import type { HowStep } from '@lib/ui/how';
import { full, SCALES, type Scale } from './scales';
import { centsOf, events, TUNES } from './tunes';

const W = 210,
  H = 140,
  X0 = 20,
  XW = 170;
const at = (id: string): Scale => SCALES.find((s) => s.id === id) as Scale;
const f = (v: number): string => String(Math.round(v * 10) / 10);
const x = (c: number): number => X0 + (c / 1200) * XW;
const svg = (b: string): string => `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" class="wsc-h">${b}</svg>`;
const txt = (px: number, py: number, t: string, c = '', a = 'middle'): string =>
  `<text x="${f(px)}" y="${py}" text-anchor="${a}" class="${c}">${t}</text>`;
const line = (x1: number, y1: number, x2: number, y2: number, c = 'wsc-h-l'): string =>
  `<path d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}" class="${c}"/>`;
const dot = (px: number, py: number, c = '', st = ''): string =>
  `<circle cx="${f(px)}" cy="${f(py)}" r="5" class="wsc-h-d ${c}"${st ? ` style="${st}"` : ''}/>`;
/** 半音ごとの鍵盤。幅はすべて同じ */
const keys = (y: number, h: number, from = 0, to = 12, px = x): string =>
  Array.from({ length: to - from + 1 }, (_, i) => {
    const k = i + from,
      w = px(100) - px(0),
      black = [1, 3, 6, 8, 10].includes(k % 12);
    return `<rect x="${f(px(k * 100) - w / 2)}" y="${y}" width="${f(w)}" height="${h}" class="${black ? 'wsc-h-kb' : 'wsc-h-kw'}"/>`;
  }).join('');
/** 音階 1 つを 1 本の線に並べる。動きは等間隔の位置から始める */
const row = (y: number, s: Scale, name: string): string => {
  const c = full(s),
    n = c.length - 1;
  return (
    txt(X0 - 5, y - 11, name, '', 'start') +
    line(x(0), y, x(1200), y) +
    c.map((v, i) => dot(x(v), y, 'wsc-k-slide', `--dx:${f(x((s.oct * i) / n) - x(v))}px`)).join('')
  );
};

const cents = (): string => {
  const y = 34;
  return svg(
    keys(y, 40) +
      [0, 100, 1200].map((c) => line(x(c), y + 46, x(c), y + 56, 'wsc-h-t')).join('') +
      `<g class="wsc-k-wipe">${Array.from({ length: 13 }, (_, i) => line(x(i * 100), y + 46, x(i * 100), y + (i % 12 ? 52 : 58), 'wsc-h-t')).join('')}${line(x(0), y + 46, x(1200), y + 46, 'wsc-h-t')}</g>` +
      txt(x(0), y + 72, '0') +
      txt(x(100) + 5, y + 72, '100') +
      txt(x(1200), y + 72, '1200') +
      txt(x(0), y - 8, 'ド') +
      txt(x(1200), y - 8, 'ド'),
  );
};
const place = (): string => {
  const c = full(at('miyako')),
    y = 84;
  return svg(
    keys(y, 34) +
      c
        .map(
          (v, i) =>
            `<g class="wsc-k-drop" style="--dy:${-22 - i * 9}px">${line(x(v), y - 24, x(v), y + 8, 'wsc-h-m')}${dot(x(v), y - 24)}</g>`,
        )
        .join('') +
      txt(W / 2, 26, '都節音階の 5 つの音'),
  );
};
const gaps = (): string =>
  svg(row(30, at('miyako'), '都節音階') + row(76, at('minyo'), '民謡音階') + row(122, at('slendro'), 'スレンドロ'));
const between = (): string => {
  const px = (c: number): number => 26 + ((c - 200) / 300) * 158,
    y = 74,
    e = at('rast').c[2],
    t = at('rastt').c[2];
  const mark = (c: number, name: string, left: boolean): string =>
    `<g class="wsc-k-slide" style="--dx:${f(px(400) - px(c))}px">${line(px(c), 46, px(c), y + 44, 'wsc-h-m')}${dot(px(c), 46)}</g>${txt(px(c) + (left ? 2 : -2), 24, name, '', left ? 'end' : 'start')}${txt(px(c) + (left ? -9 : 9), 50, String(c), 'wsc-h-n', left ? 'end' : 'start')}`;
  return svg(
    [200, 300, 400, 500]
      .map(
        (c) =>
          `<rect x="${f(px(c) - 26.3)}" y="${y}" width="52.7" height="36" class="${c === 300 ? 'wsc-h-kb' : 'wsc-h-kw'}"/>`,
      )
      .join('') +
      [
        [200, 'レ'],
        [300, 'ミ♭'],
        [400, 'ミ'],
        [500, 'ファ'],
      ]
        .map(([c, n]) => txt(px(c as number), 130, n as string))
        .join('') +
      mark(e, 'エジプト', true) +
      mark(t, 'トルコ', false),
  );
};
/** 宮調式を 2 オクターブ並べ、落ち着く音をドからラへ替えると民謡音階の並びになる */
const centre = (): string => {
  const g = at('gong').c,
    px = (c: number): number => 14 + (c / 2106) * 182,
    la = g[4],
    y = 62,
    all = [...g, ...g.map((c) => c + 1200)].filter((c) => c <= la + 1200),
    n = ['ド', 'レ', 'ミ', 'ソ', 'ラ'];
  const w = px(1200) - px(0),
    box = (c: number, k: string): string =>
      `<rect x="${f(px(c) - 8)}" y="${y - 13}" width="${f(w + 16)}" height="26" rx="13" class="${k}"${k.includes('slide') ? ` style="--dx:${f(px(0) - px(la))}px"` : ''}/>`;
  return svg(
    box(0, 'wsc-h-gh') +
      box(la, 'wsc-h-box wsc-k-slide') +
      line(px(0), y, px(la + 1200), y) +
      all.map((c, i) => dot(px(c), y, c % 1200 === la ? '' : 'wsc-h-o') + txt(px(c), y + 30, n[i % 5])).join('') +
      txt(px(0) - 8, 30, '宮調式', 'wsc-h-g', 'start') +
      txt(px(la + 1200) + 8, 30, '民謡音階', '', 'end') +
      txt(W / 2, 122, '落ち着く音をドからラへ'),
  );
};
const spread = (): string => {
  const s = at('slendro'),
    m = full(s),
    d = s.dots ?? [],
    y0 = 24,
    y1 = 104,
    xs = (c: number): number => 14 + (c / 1260) * 182;
  return svg(
    m.map((c) => line(xs(c), y0 - 6, xs(c), y1 + 6, 'wsc-h-m')).join('') +
      d
        .map((r, k) =>
          r
            .map(
              (c, i) =>
                `<circle cx="${f(xs(c))}" cy="${f(y0 + ((y1 - y0) * k) / (d.length - 1))}" r="2" class="wsc-h-p wsc-k-slide" style="--dx:${f(xs(m[i]) - xs(c))}px"/>`,
            )
            .join(''),
        )
        .join('') +
      txt(W / 2, 130, `スレンドロの楽器 ${d.length} 組`),
  );
};
const melody = (): string => {
  const part = (s: Scale, y: number, name: string): string => {
    const e = events(TUNES[0], s).slice(0, 14),
      last = e[e.length - 1],
      px = (b: number): number => 16 + (b / (last.b + last.d)) * 182,
      py = (c: number): number => y - (c / 1000) * 34;
    return (
      txt(14, y - 40, name, '', 'start') +
      e.map((h) => line(px(h.b) + 1, py(centsOf(s, h)), px(h.b + h.d) - 1, py(centsOf(s, h)), 'wsc-h-b')).join('')
    );
  };
  return svg(`${part(at('major'), 60, '長音階')}<g class="wsc-k-wipe">${part(at('miyako'), 128, '都節音階')}</g>`);
};
export const HOW: readonly HowStep[] = [
  {
    h: '音の高さの目盛り',
    fig: cents(),
    anim: 4,
    p: '1 オクターブを 1200 に分けた単位をセントと呼び、ピアノの隣の鍵盤との差は 100 セントです。',
  },
  { h: '音を置く場所', fig: place(), anim: 4, p: '音階は 1 オクターブの中のどこに旋律の音を置くかを決めたものです。' },
  {
    h: '間隔の並び',
    fig: gaps(),
    anim: 4.5,
    p: '同じ 5 つの音でも狭い間隔と広い間隔の並び方が違い、旋律の雰囲気が変わります。',
  },
  {
    h: '鍵盤の間の音',
    fig: between(),
    anim: 4,
    p: '音階「ラスト」の 3 番目の音はミ♭とミの間にあり、エジプトとトルコでも高さが違います。',
  },
  {
    h: '落ち着く音',
    fig: centre(),
    anim: 4.5,
    p: '並ぶ音が同じでも落ち着く音をドからラへ替えると、宮調式は民謡音階の並びになります。',
  },
  {
    h: '楽器ごとの違い',
    fig: spread(),
    anim: 4,
    p: '同じ名前の音階でも音の場所は楽器ごとに少しずつ違い、縦の線がその平均です。',
  },
  {
    h: '旋律の置き換え',
    fig: melody(),
    anim: 4,
    p: '旋律のリズムとおおまかな上がり下がりを保ち、選んだ音階の音に置き換えます。',
  },
];
