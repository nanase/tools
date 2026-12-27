/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG で、線と塗りの class は style.css の .rc-how にある:
 * rc-h-wood 木、rc-h-jet 息の流れ、rc-h-tube 管、rc-h-hi・rc-h-lo 圧力の揺れ（向きの違う 2 色）、
 * rc-h-on・rc-h-off ふさいだ孔と開いた孔、rc-h-ax 軸、rc-h-ln グラフの線、rc-h-pt 引き出し線、rc-h-tx 文字。
 * 押すと動く部品には rc-k-* を付ける（動きは style.css の keyframes）
 */
import type { HowStep } from '@lib/ui/how';
import { BODY } from './body';
import { field, hz } from './bore';
import { BAROQUE, GERMAN, open } from './fingers';

const f = (v: number): string => String(Math.round(v * 100) / 100);
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
const text = (x: number, y: number, s: string, anchor = 'middle', c = ''): string =>
  `<text class="rc-h-tx${c && ` ${c}`}" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${s}</text>`;
const dot = (x: number, y: number, on: boolean, r = 3, c = ''): string =>
  `<circle class="${on ? 'rc-h-on' : 'rc-h-off'}${c && ` ${c}`}" cx="${f(x)}" cy="${f(y)}" r="${r}"/>`;
const svg = (label: string, s: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${s}</svg>`;

/* ---------- 歌口の断面（工程 1・2） ---------- */
const WOOD =
  path('rc-h-wood', 'M4 10H62V34H4Z') +
  path('rc-h-wood', 'M4 42H62V70H4Z') +
  path('rc-h-wood', 'M94 41L130 14H156V41Z') +
  path('rc-h-wood', 'M4 70H156V80H4Z');
/* 1: 息が通り道を抜け、窓を渡ってエッジに届く */
const windway = svg(
  '息の通り道から出た薄い息の流れが、窓を渡ってエッジに届く様子',
  WOOD +
    path('rc-h-jet rc-k-jet', 'M0 38H92') +
    text(33, 22, '息の通り道', 'middle', 'rc-h-dk') +
    path('rc-h-pt', 'M33 25V35') +
    text(33, 60, '木の栓', 'middle', 'rc-h-dk') +
    text(134, 34, 'エッジ', 'middle', 'rc-h-dk') +
    text(78, 24, '窓') +
    text(112, 60, '管の中'),
);
/* 2: 息の流れがエッジの下（管の中）と上（笛の外）へ交互に振れる */
const edge = svg(
  '息の流れがエッジの下と上へ交互に振れる様子',
  WOOD +
    path('rc-h-jet', 'M0 38H60') +
    path('rc-h-jet rc-h-ghost rc-k-out', 'M60 38C74 38 82 36 91 28S108 11 122 5') +
    path('rc-h-jet rc-k-in', 'M60 38C74 38 83 40 94 47S116 58 136 58') +
    text(134, 34, 'エッジ', 'middle', 'rc-h-dk') +
    text(80, 14, '外へ') +
    text(82, 62, '中へ'),
);

/* ---------- 管（工程 3〜5） ---------- */
/** 図の管の左端と幅 */
const TX = 24,
  TW = 128;
/** 運指 s（なければ運指表の押さえ方）で音 m が鳴っているときの、管の中の圧力の振れ幅。y は管の中央、h は振れ幅の半分の高さ */
function swell(m: number, y: number, h: number, s = BAROQUE[m]): string {
  const p = field(BODY.b, open(s), hz(m), 97),
    at = (i: number): string => f(TX + (i / (p.length - 1)) * TW);
  let out = '',
    from = 0;
  for (let i = 1; i <= p.length; i++) {
    if (i < p.length && p[i] * p[from] > 0) continue;
    const ks = Array.from({ length: i - from }, (_, k) => from + k),
      side = (k: number, s: number): string => `${at(k)} ${f(y - s * Math.abs(p[k]) * h)}`;
    if (ks.length > 2)
      out += path(
        p[from] > 0 ? 'rc-h-hi' : 'rc-h-lo',
        `M${ks.map((k) => side(k, 1)).join('L')}L${[...ks]
          .reverse()
          .map((k) => side(k, -1))
          .join('L')}Z`,
      );
    from = i;
  }
  return out;
}
/** 上下の管の壁 */
const tube = (y: number, h: number): string =>
  path('rc-h-tube', `M${TX} ${y - h}H${TX + TW}M${TX} ${y + h}H${TX + TW}`);
/** 笛の上側の 7 つの孔を、実際の間隔で並べる。k は動きの class を付ける孔 */
const holes = (s: string, y: number, k = ''): string =>
  BODY.b.holes
    .slice(1)
    .map((o, i) => {
      const x = TX + (o.x / BODY.b.L) * TW,
        on = s[i + 1] === 'x';
      return dot(x, y, on) + (k && !on ? `<g class="${k}${7 - i}">${dot(x, y, true)}</g>` : '');
    })
    .join('');
/** 丸の見方 */
const legend =
  dot(56, 79, true, 2.8) +
  text(62, 82.5, 'ふさぐ', 'start') +
  dot(101, 79, false, 2.8) +
  text(107, 82.5, '開く', 'start');
const pivot = (c: string, x: number, y: number, s: string): string =>
  `<g class="${c}" style="transform-origin:${f(x)}px ${f(y)}px">${s}</g>`;

/* 3: 管の中の揺れ */
const length = svg(
  '両端の開いた管の中で、中ほどの圧力が最も大きく揺れる様子',
  tube(36, 20) +
    pivot('rc-k-beat', TX, 36, swell(72, 36, 17)) +
    path('rc-h-ax', `M${TX} 66V72M${TX + TW} 66V72M${TX} 69H${TX + TW}`) +
    text(TX - 4, 39, '歌口', 'end') +
    text(TX + TW / 2, 39.5, '圧力の揺れ', 'middle', 'rc-h-dk') +
    text(TX + TW / 2, 82, '管の長さ'),
);
/* 4: 孔を開けると、揺れる部分が短くなる。動きは、下の孔から 1 つずつ開けた形を順に見せる */
const finger = svg(
  '孔をすべてふさいだ低いドと下の 4 つを開けたソの、管の中の揺れ',
  text(10, 24, 'ド') +
    holes(BAROQUE[72], 6) +
    tube(21, 10) +
    swell(72, 21, 8.5) +
    text(10, 61, 'ソ') +
    holes(BAROQUE[79], 43, 'rc-k-lift rc-k-l') +
    tube(58, 10) +
    [72, 74, 76, 77]
      .map((m, i) => `<g class="rc-h-gone rc-k-s${i + 1}">${swell(m, 58, 8.5, 'x'.repeat(8 - i) + 'o'.repeat(i))}</g>`)
      .join('') +
    `<g class="rc-k-s5">${swell(79, 58, 8.5)}</g>` +
    legend,
);
/* 5: 裏の孔を少し開けると、2 つに分かれて揺れる */
const thumb = svg(
  '裏の孔をふさいだソと少し開けた高いソの、管の中の揺れ',
  text(10, 19, 'ソ') +
    tube(16, 11) +
    swell(79, 16, 9) +
    dot(TX + (98 / BODY.b.L) * TW, 34, true) +
    text(12, 58, '高い') +
    text(12, 69, 'ソ') +
    tube(60, 11) +
    `<g class="rc-h-gone rc-k-one">${swell(79, 60, 9)}</g>` +
    `<g class="rc-k-two">${swell(91, 60, 9)}</g>` +
    half(TX + (98 / BODY.b.L) * TW, 78) +
    text(TX + (98 / BODY.b.L) * TW + 7, 38, '裏の孔', 'start') +
    text(152, 83, '青と橙は逆向き', 'end'),
);
function half(x: number, y: number): string {
  return dot(x, y, false) + path('rc-h-on', `M${f(x)} ${y - 3}A3 3 0 0 0 ${f(x)} ${y + 3}Z`);
}

/* ---------- 息の強さ（工程 6） ---------- */
/** ソを吹く息の圧力（ちょうどの息に対する比）と、高さのずれ [セント]。画面側のモデル（shadow.ts）で測定した値 */
const BEND: readonly (readonly [number, number])[] = [
  [0.4, -35],
  [0.5, -24],
  [0.63, -15],
  [0.79, -8],
  [1, 0],
  [1.24, 7],
  [1.56, 14],
  [1.95, 20],
  [2.45, 27],
];
const bx = (k: number): number => 34 + ((k - 0.4) / 2.05) * 116,
  by = (c: number): number => 40 - c * 0.85;
/** 点が右へ一定の速さで進む間（1 周の 8〜65 %）に、曲線に沿って上がる割合 */
const RISE = `0,${BEND.map(([k, c]) => `${f((c + 35) / 62)} ${f(8 + (57 * (k - 0.4)) / 2.05)}%`).join(',')},1`;
const breath = svg(
  '息を強くするほど、音の高さが上がるグラフ',
  path('rc-h-ax', `M30 6V72H154M30 ${by(0)}H154`) +
    path('rc-h-ln', `M${BEND.map(([k, c]) => `${f(bx(k))} ${f(by(c))}`).join('L')}`) +
    `<g class="rc-k-right" style="--rc-x:${f(bx(0.4) - bx(2.45))}px"><g class="rc-k-rise" style="--rc-y:${f(by(-35) - by(27))}px;--how-e:linear(${RISE})">${dot(bx(2.45), by(27), true, 4.5)}</g></g>` +
    text(26, 14, '高い', 'end') +
    text(26, by(0) + 3.5, 'ソ', 'end') +
    text(26, 71, '低い', 'end') +
    text(34, 82, '弱い息', 'start') +
    text(154, 82, '強い息', 'end'),
);

/* ---------- 2 つの方式（工程 7） ---------- */
/** 0〜7 の孔を横に並べる。裏の孔（0）だけ少し離す */
const chart = (s: string, x: number, y: number): string =>
  [...s].map((c, i) => dot(x + i * 7 + (i ? 2.4 : 0), y, c === 'x', 2.8)).join('');
const systems = svg(
  'ファとファ♯の押さえ方を、バロック式とジャーマン式で比べた図',
  text(62, 16, 'バロック式') +
    text(127, 16, 'ジャーマン式') +
    text(27, 38.5, 'ファ', 'end') +
    text(27, 61.5, 'ファ♯', 'end') +
    `<g class="rc-k-f">${chart(BAROQUE[77], 36, 35) + chart(GERMAN[77], 101, 35)}</g>` +
    `<g class="rc-k-fs">${chart(BAROQUE[78], 36, 58) + chart(GERMAN[78], 101, 58)}</g>` +
    legend,
);

export const HOW: readonly HowStep[] = [
  {
    h: '息の通り道',
    fig: windway,
    anim: 3.5,
    p: '吹き込んだ息は細い通り道を抜け、薄い流れになって窓の先のエッジへ向かいます。',
  },
  {
    h: 'エッジ',
    fig: edge,
    anim: 4,
    p: '息の流れがエッジのある歌口で管の中と笛の外へ交互に振れ、管の空気を揺らします。',
  },
  {
    h: '管の長さ',
    fig: length,
    anim: 4,
    p: '管の中の揺れに合わせて息の流れも振れ、管の長さに合った速さの揺れだけが育ちます。',
  },
  {
    h: '指孔',
    fig: finger,
    anim: 4,
    p: '下の孔から開けていくと空気の揺れる部分が短くなり、音が高くなります。',
  },
  {
    h: '裏の孔',
    fig: thumb,
    anim: 4,
    p: '親指の孔を少しだけ開けると空気が 2 つに分かれて揺れ、1 オクターブ高い音が出ます。',
  },
  {
    h: '息の強さ',
    fig: breath,
    anim: 4,
    p: '息を強くすると流れがエッジに早く届き、同じ押さえ方でも音が少し高くなります。',
  },
  {
    h: '2 つの方式',
    fig: systems,
    anim: 4,
    p: 'ジャーマン式はファを押さえる指が少なく、代わりにファ♯の指が 1 本増えます。',
  },
];
