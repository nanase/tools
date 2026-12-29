/**
 * しくみの工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .tbl-how にある:
 * tbl-pipe 管、tbl-cap ふた、tbl-head ハンマーの頭、tbl-grip 柄、tbl-felt フェルト、tbl-cord ひも、tbl-ln 線、tbl-gh 揺れの幅、
 * tbl-nd 節、tbl-tx 文字。
 * 管は太い線で縦に描き、横に伸び縮みさせて曲げる（tbl-k-* の動き。線の太さは変わらない）。形と数値は tube.ts の計算を使う
 */
import type { HowStep } from '@lib/ui/how';
import { LO } from './chimes';
import { peak } from './shapes';
import { at, fitLen, makeTube, nodes } from './tube';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="tbl-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const rect = (cls: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${more}/>`;
const g = (cls: string, body: string, style = ''): string =>
  `<g class="${cls}"${style && ` style="${style}"`}>${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;

const L = fitLen(LO),
  TUBE = makeTube(L, 6),
  BARE = makeTube(L, 6, 0);
/** 縦に描く管。中心の x、上端の y、描く高さ、端の振れ [px]、描く範囲の下端（上端からの割合） */
interface Look {
  x: number;
  y: number;
  h: number;
  a: number;
  to?: number;
}
/** 部分音 k（1 から）の形の曲線。from・till は描く範囲 */
function curve(k: number, { x, y, h, a, to = 1 }: Look, till = 1): XY[] {
  const m = TUBE.modes[k - 1],
    top = peak(m);
  return Array.from({ length: 41 }, (_, i) => {
    const u = (i / 40) * till;
    return [x + (a * at(m.w, u * to)) / top, y + h * u];
  });
}
/** 曲がった管。cls の動きで左右に揺れる */
const bent = (k: number, o: Look, cls: string): string => {
  const d = line(curve(k, o)),
    cap = line(curve(k, o, Math.min(1, 5 / o.h)));
  return g(
    cls,
    path('tbl-pipe tbl-rim', d) + path('tbl-pipe', d) + path('tbl-cap tbl-rim', cap) + path('tbl-cap', cap),
    `transform-origin:${f(o.x)}px 0`,
  );
};
/** 揺れの幅 */
const swing = (k: number, o: Look): string =>
  path('tbl-gh', `${line([...curve(k, o), ...curve(k, { ...o, a: -o.a }).reverse()])}Z`);
const nodeDots = (k: number, { x, y, h }: Look): string =>
  nodes(TUBE.modes[k - 1].w)
    .map((n) => `<circle class="tbl-nd" cx="${f(x)}" cy="${f(y + h * n)}" r="1.9"/>`)
    .join('');
/** ハンマー。面の下寄りが (x, y) に、右上から斜めに当たる */
const hammer = (x: number, y: number): string =>
  g(
    'tbl-k-hit',
    `<g transform="translate(${f(x)} ${f(y)}) rotate(-24) translate(0 -3)">${path(
      'tbl-grip',
      'M8.7 6C8.7 13 7.6 13 7.6 20V46H14.4V20C14.4 13 13.3 13 13.3 6Z',
    )}${rect('tbl-head', 0, -7, 22, 14, ' rx="1.5"')}</g>`,
  );
const label = (k: number): string => `${k} 番目`;

/* 1: 叩くと曲がる */
const one = { x: 66, y: 25, h: 54, a: 9 };
const hit = swing(2, one) + bent(2, one, 'tbl-k-ring') + hammer(one.x + 13, one.y - 1);

/* 2: 細かさの違う揺れ */
const many = [2, 4, 6]
  .map((k, i) => {
    const o = { x: 28 + i * 47, y: 7, h: 58, a: 9 };
    return swing(k, o) + bent(k, o, `tbl-k-m${i}`) + text(o.x, 80, label(k));
  })
  .join('');

/* 3・4: 部分音の高さの比と、聞こえる高さ */
const AXIS = 62,
  at4 = (r: number): number => 20 + 28 * r;
const scale =
  path('tbl-ln', `M14 ${AXIS}H144`) +
  [1, 2, 3, 4].map((r) => path('tbl-ln', `M${at4(r)} ${AXIS}v4`) + text(at4(r), 78, String(r))).join('') +
  text(20, 78, '比');
const three = (cls: (i: number) => string): string =>
  [0, 1, 2]
    .map((i) =>
      path(`tbl-bar ${cls(i)}`, `M${at4(i + 2)} ${AXIS}V32`, ` style="--n:${i};transform-origin:0 ${AXIS}px"`),
    )
    .join('');
const numbers = [4, 5, 6].map((k, i) => text(at4(i + 2), 27, String(k))).join('');
const ratio = scale + three(() => 'tbl-k-rise') + numbers + text(at4(3), 13, '部分音');
const missing =
  scale +
  three(() => 'tbl-pale') +
  numbers +
  g('tbl-k-show', path('tbl-ghost', `M${at4(1)} ${AXIS}V32`) + text(at4(1) - 4, 21, '聞こえる'));

/* 5: ふたで下がる高さ（計算値） */
const drops = [1, 4, 6].map((k) => {
  const d = Math.round(1200 * Math.log2(TUBE.modes[k - 1].f / BARE.modes[k - 1].f));
  return { k, d, to: 27 - d * 0.32 };
});
const straight = (x: number, cap: boolean): string =>
  rect('tbl-solid', x - 3.5, 12, 7, 54) +
  (cap ? rect('tbl-solid tbl-k-cap', x - 5, 8, 10, 9, ' rx="1"') : '') +
  text(x, 80, cap ? 'あり' : 'なし');
const weight =
  straight(18, false) +
  straight(46, true) +
  text(107, 11, '部分音') +
  drops
    .map(({ k, d, to }, i) => {
      const x = 79 + i * 28;
      return (
        text(x, 22, String(k)) +
        g('tbl-k-drop', path('tbl-ar', `M${x} 27V${f(to)}M${x - 4} ${f(to - 4)}L${x} ${f(to)}L${x + 4} ${f(to - 4)}`)) +
        text(x, to + 12, `−${-d}`)
      );
    })
    .join('');

/* 6: 上端はどの揺れでも大きく動く */
const ends =
  [4, 5, 6]
    .map((k, i) => {
      const o = { x: 42 + i * 41, y: 12, h: 53, a: 10 };
      return swing(k, o) + bent(k, o, 'tbl-k-sway') + nodeDots(k, o) + text(o.x, 80, label(k));
    })
    .join('') +
  path('tbl-dash', 'M24 12H146') +
  text(12, 15, '上端');

/* 7: 節の近くにひもを通す。上端から長さの 12 % までを大きく描く */
const near = { x: 75, y: 9, h: 70, a: 17, to: 0.12 },
  nodeY = near.y + (near.h * nodes(TUBE.modes[4].w)[0]) / near.to;
const hang =
  swing(5, near) +
  bent(5, near, 'tbl-k-sway tbl-thick') +
  [-1, 1]
    .map(
      (e) =>
        path('tbl-cord', `M${75 + e * 40} ${f(nodeY - 7)}Q${75 + e * 20} ${f(nodeY)} 75 ${f(nodeY)}`) +
        `<circle class="tbl-peg" cx="${75 + e * 40}" cy="${f(nodeY - 7)}" r="3"/>`,
    )
    .join('') +
  `<circle class="tbl-nd" cx="75" cy="${f(nodeY)}" r="3"/>` +
  text(75 + 24, nodeY + 14, '節') +
  text(75 - 34, nodeY + 14, 'ひも');

/* 8: フェルトで止める */
const still = { x: 60, y: 8, h: 70, a: 9 };
const damp =
  swing(3, still) +
  bent(3, still, 'tbl-k-stop') +
  g('tbl-k-press', rect('tbl-felt', 64.5, 45, 7, 15) + rect('tbl-solid tbl-steel', 71.5, 43, 6, 19)) +
  text(108, 56, 'フェルト');

export const STEPS: readonly HowStep[] = [
  {
    h: '叩くと管が曲がる',
    fig: svg(hit),
    p: '上端を叩かれた管はわずかに曲がり、元の形に戻ろうとして細かく揺れ続けます。',
    anim: true,
  },
  {
    h: '高さの違う音が同時に出る',
    fig: svg(many),
    p: '細かさの違う揺れが同時に起こり、それぞれが高さの違う部分音を鳴らします。',
    anim: true,
  },
  {
    h: '3 つの部分音が 2 : 3 : 4 に並ぶ',
    fig: svg(ratio),
    p: '4・5・6 番目の部分音の高さは、およそ 2 : 3 : 4 の比になります。',
    anim: true,
  },
  {
    h: '鳴っていない高さが聞こえる',
    fig: svg(missing),
    p: '耳は 2 : 3 : 4 の並びから、比が 1 に当たる低い高さの音を感じ取ります。',
    anim: true,
  },
  {
    h: 'ふたの重さで音が下がる',
    fig: svg(weight),
    p: '上端のふたは重りとして働き、低い部分音ほど高さを大きく下げます。',
    sub: '図の数値は C4 の管の計算値で、単位はセント（半音の 100 分の 1）です。',
    anim: true,
  },
  {
    h: '上端はどの部分音も鳴らせる',
    fig: svg(ends),
    p: '上端はどの揺れでも大きく動くので、叩くとすべての部分音が鳴ります。',
    anim: true,
  },
  {
    h: '節の近くで吊す',
    fig: svg(hang),
    p: '揺れない「節」の近くにひもを通すと、揺れが逃げにくく音が長く響きます。',
    anim: true,
  },
  {
    h: 'フェルトで響きを止める',
    fig: svg(damp),
    p: 'ペダルを離すとフェルトが管に触れ、揺れをすばやく止めます。',
    anim: true,
  },
];
