/**
 * 指板の図の動かない部分（ヘッド・指板・胴・サウンドホール・駒）の SVG。弦を大きく見せるため、胴はネックとのつなぎ目から
 * 駒の先までを描き、ふくらみの外側・ヘッドの先・胴の端は図の外へ出す。
 * 胴・穴・駒は弦長と同じ縮尺（実寸）で、弦の間隔とネックの幅だけを押しやすいように広げる
 */
import { fretX } from '@lib/acoustics/guitar/strings';
import { mulberry32 } from '@lib/num/rng';

/** 図の座標: 幅・高さ（弦長の上限の 700 mm でも、くびれの縁が上下に出ない高さ）、ナットと駒の x、弦の中心の y、ナットと駒での弦の間隔 */
export const W = 1120,
  H = 316,
  X0 = 90,
  XB = 1062,
  YC = 158,
  SN = 28,
  SB = 37;
/** 弦の番号のランプの x と半径 */
export const LED_X = X0 - 31,
  LED_R = 9.5;

export type BodyKind = 'classical' | 'dread';

export interface ArtGeo {
  /** 弦長 [m]・フレットの数 */
  L: number;
  frets: number;
  /** 胴の形 */
  body: BodyKind;
  /** サウンドホールの直径 [m] */
  dh: number;
  /** 弦の外径 [m] と巻弦か（1 弦から） */
  d: readonly number[];
  wound: readonly boolean[];
  /** ナイロン弦のセットか */
  nylon: boolean;
}

/** 弦 si（0 が 1 弦）の、x での y */
export const strY = (si: number, x: number): number => YC + (si - 2.5) * (SN + ((SB - SN) * (x - X0)) / (XB - X0));
/** ナットからの距離 [m] → x */
export const xOf = (L: number, m: number): number => X0 + (m / L) * (XB - X0);
/** 指板の終わり（最後のフレットの少し先） [m] */
export const boardEnd = (g: Pick<ArtGeo, 'L' | 'frets'>): number => fretX(g.L, g.frets) + 0.008;

type Pt = readonly [number, number];
/**
 * 胴の輪郭の半分 [mm]（つなぎ目からの距離、中心線からの幅）。始点と、3 点ずつの 3 次ベジェ曲線。
 * 幅（上のふくらみ・くびれ・下のふくらみ）と長さは、クラシックが Córdoba の Hauser 型の仕様の 273・235・368・483 mm、
 * ドレッドノートが 292・273・397・508 mm。くびれとふくらみの前後の位置は、この寸法に合わせて決めた
 */
export const OUTLINE: Record<BodyKind, readonly Pt[]> = {
  classical: [
    [0, 28],
    [0, 88],
    [38, 136.5],
    [92, 136.5],
    [132, 136.5],
    [156, 117.5],
    [192, 117.5],
    [250, 117.5],
    [272, 184],
    [352, 184],
    [440, 184],
    [483, 110],
    [483, 0],
  ],
  dread: [
    [0, 28],
    [0, 112],
    [24, 146],
    [82, 146],
    [125, 146],
    [162, 136.5],
    [198, 136.5],
    [259, 136.5],
    [282, 198.5],
    [365, 198.5],
    [455, 198.5],
    [508, 130],
    [508, 0],
  ],
};
/** 胴とつながるフレット */
const JOIN: Record<BodyKind, number> = { classical: 12, dread: 14 };
/** 駒の幅の半分 [mm] */
const BRIDGE: Record<BodyKind, number> = { classical: 95, dread: 78 };
/** 指板の縁と外側の弦の間 */
const PAD = 14;

const n1 = (v: number) => v.toFixed(1);
const top = (x: number) => strY(0, x) - PAD;
const bot = (x: number) => strY(5, x) + PAD;
const SIX = [0, 1, 2, 3, 4, 5];

/** 胴の輪郭の path。join はつなぎ目の x、mm は 1 mm の長さ */
function bodyPath(o: readonly Pt[], join: number, mm: number): string {
  const pt = ([x, y]: Pt, s: number) => `${n1(join + x * mm)} ${n1(YC + s * y * mm)}`;
  let d = `M${pt(o[0], -1)}`;
  for (let i = 1; i < o.length; i += 3) d += `C${pt(o[i], -1)} ${pt(o[i + 1], -1)} ${pt(o[i + 2], -1)}`;
  for (let i = o.length - 1; i > 0; i -= 3) d += `C${pt(o[i - 1], 1)} ${pt(o[i - 2], 1)} ${pt(o[i - 3], 1)}`;
  return `${d}Z`;
}

const stops = (list: readonly (readonly [number, string])[]) =>
  list.map(([o, c]) => `<stop offset="${o}" stop-color="var(--nk-${c})"/>`).join('');
/** 塗りのグラデーション（表板・濃い木・フレット）と、胴と指板の切り抜き */
function defs(body: string, board: string): string {
  return `<defs><clipPath id="nk-cb"><path d="${body}"/></clipPath><clipPath id="nk-cf"><path d="${board}"/></clipPath><linearGradient id="nk-gt" x2="0" y2="1">${stops(
    [
      [0, 'top2'],
      [0.5, 'top'],
      [1, 'top2'],
    ],
  )}</linearGradient><linearGradient id="nk-gw" x2="0" y2="1">${stops([
    [0, 'wood2'],
    [0.2, 'wood'],
    [0.8, 'wood'],
    [1, 'wood2'],
  ])}</linearGradient><linearGradient id="nk-gm">${stops([
    [0, 'fr2'],
    [0.4, 'fr'],
    [1, 'fr2'],
  ])}</linearGradient></defs>`;
}

/** 動かない所（ヘッドと駒）の弦 1 本。色と太さは指板の上の弦に合わせる */
const strand = (g: ArtGeo, si: number, d: string) =>
  `<path class="nk-hs${g.wound[si] ? ' wd' : ''}${g.nylon ? ' ny' : ''}" stroke-width="${Math.max(1, 2000 * g.d[si]).toFixed(1)}" d="${d}"/>`;

/** 駒。クラシックは薄い板の上に弦を結ぶ台、ドレッドノートは後ろの中央がふくらんだ板にピン */
function bridge(g: ArtGeo, mm: number): string {
  const b = BRIDGE[g.body] * mm,
    y0 = YC - b,
    y1 = YC + b,
    s0 = top(XB) - 6,
    sh = bot(XB) + 6 - s0,
    classical = g.body === 'classical',
    plate = classical
      ? `M${XB - 9} ${n1(y0)}h28q5 0 5 5V${n1(y1 - 5)}q0 5 -5 5h-28q-5 0 -5 -5V${n1(y0 + 5)}q0 -5 5 -5Z`
      : `M${XB - 9} ${n1(y0)}h33q6 0 6 6V${YC - 70}C${XB + 30} ${YC - 48} ${XB + 39} ${YC - 38} ${XB + 39} ${YC}S${XB + 30} ${YC + 48} ${XB + 30} ${YC + 70}V${n1(y1 - 6)}q0 6 -6 6h-33q-4 0 -4 -4V${n1(y0 + 4)}q0 -4 4 -4Z`;
  let h = `<path class="nk-shd" transform="translate(2 3)" d="${plate}"/><path fill="url(#nk-gw)" d="${plate}"/>`;
  if (classical)
    h += `<rect class="nk-shd" x="${XB - 12}" y="${n1(s0 + 2)}" width="42" height="${n1(sh)}" rx="3"/><rect class="nk-blk" x="${XB - 13}" y="${n1(s0)}" width="42" height="${n1(sh)}" rx="3"/>`;
  h += `<rect class="nk-bone" x="${XB - 2.5}" y="${n1(s0 + 7)}" width="5" height="${n1(sh - 14)}" rx="2"/>`;
  for (const si of SIX) {
    const y = n1(strY(si, XB));
    h += classical
      ? `${strand(g, si, `M${XB} ${y}h27`)}<path class="nk-tie" d="M${XB + 10} ${y}m0 -4l4 8m1.5 -8l4 8"/><circle class="nk-tieh" cx="${XB + 26}" cy="${y}" r="2.6"/>`
      : `${strand(g, si, `M${XB} ${y}h20`)}<circle class="nk-pin" cx="${XB + 20}" cy="${y}" r="4.4"/>`;
  }
  return h;
}

/** ヘッド（先は図の外）。クラシックは溝の中の軸、ドレッドノートは縁に並ぶ糸巻きの柱へ弦を渡す */
function head(g: ArtGeo): string {
  const y0 = top(X0),
    y1 = bot(X0),
    classical = g.body === 'classical';
  let h = `<path fill="url(#nk-gw)" d="M0 ${n1(y0 - 8)}L${X0 - 40} ${n1(y0 - 6)}Q${X0 - 14} ${n1(y0 - 5)} ${X0} ${n1(y0)}V${n1(y1)}Q${X0 - 14} ${n1(y1 + 5)} ${X0 - 40} ${n1(y1 + 6)}L0 ${n1(y1 + 8)}Z"/>`;
  if (classical)
    for (const s of [-1, 1])
      h += `<path class="nk-slot" d="M0 ${YC + s * 42 - 19}H${X0 - 68}a19 19 0 0 1 0 38H0Z"/><rect class="nk-rol" x="${X0 - 78}" y="${YC + s * 42 - 19}" width="11" height="38"/>`;
  for (const si of SIX) {
    /* 図の外側の弦（1 弦と 6 弦）がナットに近い糸巻きへ向かう */
    const s = si < 3 ? -1 : 1,
      n = si < 3 ? si : 5 - si,
      from = `M${X0} ${n1(strY(si, X0))}`;
    if (classical) {
      const y = YC + s * [55, 42, 29][n];
      h += strand(g, si, `${from}L${X0 - 52} ${y}H${n ? 0 : X0 - 73}`);
    } else {
      const x = X0 - 66 - 40 * n;
      h += `<circle class="nk-post" cx="${x}" cy="${YC + s * 72}" r="8"/>${strand(g, si, `${from}L${x} ${YC + s * 64}`)}`;
    }
  }
  return h;
}

/** 動かない部分をまとめて描く */
export function neckArt(g: ArtGeo): string {
  const X = (m: number) => xOf(g.L, m),
    mm = (XB - X0) / g.L / 1000,
    xe = X(boardEnd(g)),
    join = X(fretX(g.L, JOIN[g.body])),
    r = (g.dh / 2) * 1000 * mm,
    /* 指板の端が穴の縁に少しかかる */
    hx = xe + r - 3 * mm,
    body = bodyPath(OUTLINE[g.body], join, mm),
    board = `M${X0} ${n1(top(X0))}L${n1(xe)} ${n1(top(xe))}V${n1(bot(xe))}L${X0} ${n1(bot(X0))}Z`,
    rnd = mulberry32(7);
  let h = defs(body, board);
  /* 表板: 木目と、中央の継ぎ目、縁の飾り */
  h += `<path fill="url(#nk-gt)" d="${body}"/><g clip-path="url(#nk-cb)">`;
  for (let y = 2; y < H; y += 3 + 3.5 * rnd())
    h += `<path class="nk-gr" d="M${n1(join)} ${n1(y)}Q${n1(join + 300)} ${n1(y + 3 * (rnd() - 0.5))} ${W} ${n1(y)}" opacity="${(0.12 + 0.3 * rnd()).toFixed(2)}"/>`;
  h += `<path class="nk-gr" d="M${n1(join)} ${YC}H${W}" opacity=".55"/><path class="nk-shd" d="${board}" transform="translate(3 4)"/></g>`;
  h += `<path class="nk-bnd" d="${body}"/><path class="nk-bnd in" d="${body}"/>`;
  /* ロゼッタと穴 */
  for (const [c, k] of [
    ['nk-r0', 14],
    ['nk-r1', 14],
    ['nk-r2', 14],
    ['nk-r3', 23],
    ['nk-r3', 5],
  ] as const)
    h += `<circle class="nk-ros ${c}" cx="${n1(hx)}" cy="${YC}" r="${n1(r + k)}"/>`;
  h += `<circle class="nk-hole" cx="${n1(hx)}" cy="${YC}" r="${n1(r)}"/>`;
  h += bridge(g, mm) + head(g);
  /* 指板 */
  h += `<g clip-path="url(#nk-cf)"><rect fill="url(#nk-gw)" x="${X0}" y="${n1(top(xe))}" width="${n1(xe - X0)}" height="${n1(bot(xe) - top(xe))}"/>`;
  for (let i = 0; i < 70; i++) {
    const x = X0 + rnd() * (xe - X0),
      y = top(xe) + rnd() * (bot(xe) - top(xe)),
      l = 40 + 160 * rnd();
    h += `<path class="nk-gw" d="M${n1(x)} ${n1(y)}q${n1(l / 2)} ${n1(5 * (rnd() - 0.5))} ${n1(l)} ${n1(3 * (rnd() - 0.5))}" opacity="${(0.15 + 0.45 * rnd()).toFixed(2)}"/>`;
  }
  h += '</g>';
  /* ポジションマークとフレットの番号。番号が胴の縁に重なるときは横へよける */
  for (const n of [3, 5, 7, 9, 12, 15, 17, 19].filter((v) => v <= g.frets)) {
    const x = X((fretX(g.L, n - 1) + fretX(g.L, n)) / 2),
      dy = strY(4.5, x) - YC,
      tx = x < join ? Math.min(x, join - 14) : Math.max(x, join + 17);
    for (const y of n === 12 ? [YC - dy, YC + dy] : [YC])
      h += `<circle class="nk-in" cx="${n1(x)}" cy="${n1(y)}" r="4.6"/>`;
    h += `<text class="nk-n${x > join ? ' on' : ''}" x="${n1(tx)}" y="${n1(bot(x) + 18)}" text-anchor="middle">${n}</text>`;
  }
  for (let n = 1; n <= g.frets; n++) {
    const x = X(fretX(g.L, n)),
      y = top(x) + 0.5,
      len = bot(x) - y - 0.5;
    h += `<rect class="nk-shd" x="${n1(x + 1.4)}" y="${n1(y)}" width="2" height="${n1(len)}"/><rect fill="url(#nk-gm)" x="${n1(x - 1.6)}" y="${n1(y)}" width="3.2" height="${n1(len)}" rx="1"/>`;
  }
  h += `<rect class="nk-bone" x="${X0 - 5}" y="${n1(top(X0) + 1)}" width="7" height="${n1(bot(X0) - top(X0) - 2)}" rx="2"/>`;
  return h;
}
