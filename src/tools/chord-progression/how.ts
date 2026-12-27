/**
 * 「しくみ」パネル: 和音の地図の読み方とバンドの鳴らし方を 6 つの小さな図と短い説明で順に見せる。
 * 押すと動く部品には cp-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import { STYLES } from './band';
import { block, carSvg, type P, railSvg, tileShadow, tileSide, tileTop } from './how-solid';

type Pt = P;
const num = (v: number) => String(+v.toFixed(6));
/** 再生の a% から b% のあいだに始まりの姿から止まった絵へ移る（styles/how.css の --how-e） */
const at = (a: number, b: number) => `--how-e:linear(0,${a ? `0 ${num(a)}%,` : ''}1 ${num(b)}%,1)`;
/** 部品の class と、動く部品なら足す class と style（x） */
const k = (c: string, x?: readonly [string, string]) => (x ? ` class="${c} ${x[0]}" style="${x[1]}"` : ` class="${c}"`);
/** タイルの厚み */
const TH = 5;
const triText = (t: string, cx: number, cy: number, x?: readonly [string, string]) =>
  `<text${k('cp-ht', x)} x="${cx}" y="${cy + 4}" text-anchor="middle">${t}</text>`;
const pairs = (p: readonly number[]): Pt[] => [
  [p[0], p[1]],
  [p[2], p[3]],
  [p[4], p[5]],
];
/** 厚みのある三角形のタイルと和音の名前 */
const tri = (p: readonly number[], fn: string, t: string, cx: number, cy: number) =>
  tileShadow(pairs(p), TH) + tileSide(pairs(p), fn, TH) + tileTop(pairs(p), fn) + triText(t, cx, cy);
const note = (x: number, y: number, t: string, kx?: readonly [string, string]) =>
  `<text${k('cp-hs', kx)} x="${x}" y="${y}" text-anchor="middle">${t}</text>`;

/* 01 和音の地図: 音の名前は 1 つ前の音（左の音・左下の音）の所から右・右上へずれて出て、続いて上向き・下向きの三角形が出る */
const MAP_NOTE = (dx: number, dy: number, a: number) =>
  ['cp-k-mv', `--cp-dx:${dx}px;--cp-dy:${dy}px;${at(a, a + 10)}`] as const;
const mapNote = (i: number, top: boolean, t: string) =>
  top
    ? note(27 + i * 38, 10, t, MAP_NOTE(-19, 57, i * 11))
    : note(8 + i * 38, 67, t, i ? MAP_NOTE(-38, 0, (i - 1) * 11) : undefined);
const mapTri = (body: string, up: boolean) => `<g class="cp-k-in" style="${up ? at(38, 50) : at(53, 65)}">${body}</g>`;

/* 02 隣の和音: 隣の三角形は、共通の辺（p1・p2）を軸に今の和音 C から裏返って出る。
   辺と C の残りの頂点 g で張る斜めの座標（matrix(B)）の中では、裏返しが scaleY(-1) skewX(45deg) になる（style.css の cp-k-flip）。
   止まった絵では B と B⁻¹ が打ち消し合う */
const flip = (p1: Pt, p2: Pt, g: Pt, path: (attr: string) => string, a: number) => {
  const [m, n, o, q, e, f] = [p2[0] - p1[0], p2[1] - p1[1], g[0] - p1[0], g[1] - p1[1], p1[0], p1[1]];
  const det = m * q - n * o;
  const inv = [q / det, -n / det, -o / det, m / det, (o * f - q * e) / det, (n * e - m * f) / det];
  return `<g transform="matrix(${[m, n, o, q, e, f].join(' ')})"><g class="cp-k-flip" style="${at(a, a + 18)}">${path(` transform="matrix(${inv.map(num).join(' ')})"`)}</g></g>`;
};
const C_L: Pt = [56, 34],
  C_R: Pt = [94, 34],
  C_TOP: Pt = [75, 4];

/** 裏返り終わってからタイルの厚みが出る */
const edge = (ps: readonly Pt[], a: number, b: number) =>
  `<g class="cp-k-in" style="${at(a, b)}">${tileShadow(ps, TH)}${tileSide(ps, 'T', TH)}</g>`;

/* 03 機能: 緊張が高い役割ほど高い台にする。T から S・D へ上がり、D から T へ下りて戻る */
const FN = (x: number, h: number, f: string, a?: readonly [number, number]) => {
  const g = `${block(x, 58 - h, 32, h, f)}<text class="cp-ht" x="${x + 16}" y="${58 - h / 2 + 4.5}" text-anchor="middle">${f}</text>`;
  return a ? `<g class="cp-k-in" style="${at(...a)}">${g}</g>` : g;
};
const hop = (d: string, tip: string, e: [number, number], h: [number, number]) =>
  `<path${k('cp-hl', ['cp-k-draw', at(...e)])} pathLength="1" d="${d}" stroke-width="2.4"/><path${k('cp-hh', ['cp-k-in', at(...h)])} d="${tip}"/>`;

/* 04 つながりの強さ: Ⅴ から次の和音へ、強いつながりから順に矢印が伸びる。矢じりの先は箱の左の辺（x=100） */
const link = (y: number, lv: number, a: number) => {
  const yc = y + 9,
    dx = 61,
    dy = yc - 33,
    len = Math.hypot(dx, dy),
    [ux, uy] = [dx / len, dy / len],
    ty = 33 + (dy * 66) / dx,
    [bx, by] = [100 - 6 * ux, ty - 6 * uy],
    pt = (x: number, y: number) => `${num(x)} ${num(y)}`;
  return `<g class="cp-k-grow" style="${at(a, a + 18)}">${lv === 1 ? '' : `<path class="cp-s-under" d="M34 34.6L${100 - 5} ${yc + 1.6}" stroke-width="${[0, 1.4, 2.8, 5][lv]}"/>`}<path class="cp-hl${lv === 1 ? ' d' : ''}" d="M34 33L${100 - 5} ${yc}" stroke-width="${[0, 1.4, 2.8, 5][lv]}"/><path class="cp-hh" d="M${pt(100, ty)}L${pt(bx - 4 * uy, by + 4 * ux)}L${pt(bx + 4 * uy, by - 4 * ux)}z"/></g>`;
};

/* 05 緊張と解決: トロッコは最初の Ⅰ から線路をたどって Ⅴ の高い所まで登り、最後の Ⅰ まで下りきる。
   横は一定の速さ（cp-k-x）、縦は線路の高さに合わせた緩急（cp-k-y） */
const CAR_X0 = 12,
  CAR_X = 131,
  CAR_Y = 36,
  /** Ⅴ の頂上の高さ（style.css の cp-k-y の from） */
  CAR_TOP = 10;
/** 線路（cp-hrail）の x での高さ。坂は 3 次ベジエ曲線 */
const railY = (x: number) => {
  const slope = (x0: number, y0: number, c1: Pt, c2: Pt, x1: number, y1: number) => {
    let lo = 0,
      hi = 1;
    const bez = (t: number, a: number, b: number, c: number, d: number) =>
      (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (bez(mid, x0, c1[0], c2[0], x1) < x) lo = mid;
      else hi = mid;
    }
    return bez(lo, y0, c1[1], c2[1], y1);
  };
  if (x <= 30) return 36;
  if (x < 44) return slope(30, 36, [38, 36], [36, 24], 44, 24);
  if (x <= 66) return 24;
  if (x < 80) return slope(66, 24, [74, 24], [72, 10], 80, 10);
  if (x <= 104) return 10;
  if (x < 118) return slope(104, 10, [112, 10], [110, 36], 118, 36);
  return 36;
};
const CAR_EASE = `linear(${Array.from({ length: 105 }, (_, i) => {
  const t = (i * 65) / 104;
  const x = CAR_X0 + ((CAR_X - CAR_X0) * t) / 65;
  /* 車輪（中心から ±4.8）の高いほうが線路に載る */
  const y = Math.min(railY(x - 4.8), railY(x + 4.8));
  return `${num(+((y - CAR_TOP) / (CAR_Y - CAR_TOP)).toFixed(4))} ${+t.toFixed(2)}%`;
}).join(',')},1)`;

const RAIL = railSvg(railY, 2, 147, [4, 16, 28, 40, 52, 64, 76, 88, 100, 112, 124, 136, 145.5], 50);
const plate = (x: number, f: string, t: string) =>
  `<rect class="cp-s-plate cp-h${f}" x="${x}" y="50" width="35" height="16" rx="2.5"/><text class="cp-ht" x="${x + 17.5}" y="62.3" text-anchor="middle">${t}</text>`;

/* バンドの図はポップの 4 拍子の型そのもの。06 では、鳴らす点が 1 小節の 16 歩を左から順に打つ */
const POP = STYLES.pop[4],
  hits = (s: string) => [...s].map((c) => c !== '.'),
  drums = hits(POP.k).map((v, i) => v || POP.s[i] === 'x'),
  ROWS: [string, boolean[]][] = [
    ['ドラム', drums],
    ['ベース', hits(POP.b)],
    ['鍵盤', hits(POP.c)],
    ['ギター', hits(POP.g)],
  ];
const STEP_T = 65 / 16;
/* vh は図の高さ（幅は 150） */
export const STEPS: { h: string; svg: string; p: string; vh: number; anim?: number }[] = [
  {
    h: '和音の地図',
    anim: 5,
    vh: 72,
    svg: `<g transform="translate(10 1)">${mapTri(tri([46.6, 48.6, 64, 17, 29, 17], 'T', 'Am', 46.5, 28), false)}${mapTri(tri([84.6, 48.6, 102, 17, 67, 17], 'T', 'Em', 84.5, 28), false)}${mapTri(tri([9, 50, 45, 50, 27, 18.4], 'S', 'F', 27, 39), true)}${mapTri(tri([47, 50, 83, 50, 65, 18.4], 'T', 'C', 65, 39), true)}${mapTri(tri([85, 50, 121, 50, 103, 18.4], 'D', 'G', 103, 39), true)}${['F', 'C', 'G', 'D'].map((t, i) => mapNote(i, false, t)).join('')}${['A', 'E', 'B'].map((t, i) => mapNote(i, true, t)).join('')}</g>`,
    p: '音は右へ完全 5 度・右上へ長 3 度ずつ上がり、上向きの三角形が長三和音で下向きが短三和音です。',
  },
  {
    h: '隣の和音',
    anim: 4.5,
    vh: 78,
    svg: `<g transform="translate(0 4)">${tileShadow([C_L, C_R, C_TOP], TH)}${tileSide([C_L, C_R, C_TOP], 'T', TH)}${edge(
      [
        [56, 34],
        [75, 4],
        [37, 4],
      ],
      16,
      22,
    )}${edge(
      [
        [94, 34],
        [113, 4],
        [75, 4],
      ],
      38,
      44,
    )}${edge(
      [
        [56, 34],
        [94, 34],
        [75, 64],
      ],
      60,
      65,
    )}${flip(
      C_L,
      C_TOP,
      C_R,
      (t) =>
        tileTop(
          [
            [56, 34],
            [75, 4],
            [37, 4],
          ],
          'T',
          t,
        ),
      0,
    )}${triText('Am', 54.5, 14, ['cp-k-in', at(16, 22)])}${flip(
      C_R,
      C_TOP,
      C_L,
      (t) =>
        tileTop(
          [
            [94, 34],
            [113, 4],
            [75, 4],
          ],
          'T',
          t,
        ),
      22,
    )}${triText('Em', 95.5, 14, ['cp-k-in', at(38, 44)])}${flip(
      C_L,
      C_R,
      C_TOP,
      (t) =>
        tileTop(
          [
            [56, 34],
            [94, 34],
            [75, 64],
          ],
          'T',
          t,
        ),
      44,
    )}${triText('Cm', 75, 44, ['cp-k-in', at(60, 65)])}<path class="cp-s-top cp-hT cp-hcur" d="M56 34L94 34L75 4z"/><text class="cp-ht" x="75" y="28" text-anchor="middle">C</text></g>`,
    p: '辺で隣り合う和音は 2 音が同じなので 1 音だけ動かして移れます。',
  },
  {
    h: '機能',
    anim: 4.5,
    vh: 78,
    svg: `<g transform="translate(0 6)">${FN(8, 15, 'T')}${FN(58, 28, 'S', [10, 16])}${FN(108, 42, 'D', [28, 34])}${hop('M46.4 39.5C46.8 32 48.4 27 52 24.9', 'M57 25.4l-7 -5.2l-.8 8.4z', [0, 8], [7, 10])}${hop('M80 25C84 15 92 10 100 10', 'M107 11.4l-7 -5.2l-.8 8.4z', [18, 26], [25, 28])}${hop('M124 58V67H24V64', 'M24 58.6l-4.2 6.4h8.4z', [36, 60], [59, 65])}<text class="cp-hs" x="1.6" y="31" text-anchor="start">落ち着く</text><text${k('cp-hs', ['cp-k-in', at(28, 34)])} x="146" y="6" text-anchor="end">戻りたい</text></g>`,
    p: '地図の色はトニック（T）・サブドミナント（S）・ドミナント（D）の 3 つの役割を表します。',
  },
  {
    h: 'つながりの強さ',
    anim: 4,
    vh: 78,
    svg: `<g transform="translate(-1 7)">${block(4, 22, 30, 24, 'D')}<text class="cp-ht" x="19" y="38.5" text-anchor="middle">Ⅴ</text>${(
      [
        ['Ⅰ', 3, 4, 'T'],
        ['Ⅵm', 2, 26, 'T'],
        ['Ⅱm', 1, 48, 'S'],
      ] as const
    )
      .map(
        ([t, lv, y, f], i) =>
          `${block(101, y, 36, 16, f)}<text class="cp-ht" x="119" y="${y + 12.4}" text-anchor="middle">${t}</text>${link(y, lv, i * 23)}`,
      )
      .join('')}</g>`,
    p: '和声の教科書の表を元に和音のつながりを 3 段に分け、定番ほど太く示します。',
  },
  {
    h: '緊張と解決',
    vh: 86,
    anim: 4.5,
    svg: `<g transform="translate(0 16)">${RAIL}${plate(4, 'T', 'Ⅰ')}${plate(40, 'S', 'Ⅳ')}${plate(76, 'D', 'Ⅴ')}${plate(112, 'T', 'Ⅰ')}<g class="cp-k-in" style="${at(55, 63)}"><path class="cp-hl" d="M117 34V9" stroke-width="1.5"/><rect class="cp-hh" x="117" y="-3" width="26" height="12" rx="2"/><text class="cp-hfl" x="130" y="6" text-anchor="middle">解決</text></g><g class="cp-k-x"><g class="cp-k-y" style="--how-e:${CAR_EASE}"><g transform="translate(${CAR_X} ${CAR_Y}) scale(.8)">${carSvg()}</g></g></g></g>`,
    p: '緊張はドミナントで高くトニックで低く、ドミナントからトニックへ落ちる所が解決（終止）です。',
  },
  {
    h: 'バンド',
    anim: 4,
    vh: 78,
    svg: `<path class="cp-s-case" d="M36 5h110v62h-110z"/><path class="cp-s-lip" d="M36 67h110v5h-110z"/>${ROWS.map(
      ([n, v], r) =>
        `<text class="cp-hs" x="1" y="${17.5 + r * 15.5}">${n}</text>${v
          .map((on, i) => {
            const x = 38.7 + i * 6.5 + Math.floor(i / 4) * 0.9,
              y = 10 + r * 15.5;
            return `<rect class="cp-s-pit" x="${num(x)}" y="${y}" width="5" height="8.4" rx="1"/>${
              on
                ? `<g${k('cp-s-key', ['cp-k-hit', at(+(i * STEP_T).toFixed(2), +(i * STEP_T + 1.5).toFixed(2))])}><rect class="cp-s-ke" x="${num(x)}" y="${y + 1}" width="5" height="7.4" rx="1"/><rect x="${num(x)}" y="${y - 1}" width="5" height="7.4" rx="1"/></g>`
                : ''
            }`;
          })
          .join('')}`,
    ).join('')}`,
    p: 'スタイルのパターン（1 小節 16 ステップ）に沿ってドラムがリズムを刻み、ベース・鍵盤・ギターが和音の音を弾きます。',
  },
];
