/**
 * ヴァイオリンの図: 上から見た図・演奏者の目線の図（透視図）・駒の側から見た図。
 * 楽器の形は図を作るときに 1 回だけ描き、弓・指・弦の振れ・矢印は表示の状態（View）から毎回描き直す。
 * 上から見た図と演奏者の目線の図は、弦を押すとその位置を押さえて弾く（onPress）
 */

import {
  BRIDGE,
  BRIDGE_M,
  BTOP,
  crPts,
  HEART,
  OUTLINE,
  outlineIn,
  PEGS,
  type Pts,
  STR_NUT,
  STR_U,
} from '@lib/cards/shared/violin-shapes';
import { mulberry32 } from '@lib/num/rng';
import { esc, svgEl } from '@lib/ui/dom';
import { svgXY } from '@lib/ui/svg-point';
import { LEVELS } from './params';
import { OPEN } from './perform';
import { HAIR } from './player';
import { L0 } from './strings';

/** 表示の状態（弦は 0 = E 線 … 3 = G 線） */
export interface View {
  /** 弦ごと: 弓が触れている割合・音の高さ（MIDI）・弦の中ほどの全振幅 [m] */
  c: readonly number[];
  n: readonly number[];
  a: readonly number[];
  /** 弓速 [m/s]（下げ弓が正）・弓圧 [N]（全部の弦の和）・弓が触れる位置の駒からの距離 [mm] */
  vb: number;
  fb: number;
  xb: number;
  /** 弓が触れる位置 ÷ 振動する長さ（いちばん高い弦） */
  beta: number;
  /** 弓の向き（弓が止まっているときの表示に使う。1 = 下げ弓） */
  dir: number;
  /** 弓の毛の元（毛箱の側）から、弦に触れる点までの長さ [m] */
  pos: number;
  /** 弓が当たっているか */
  bowing: boolean;
  /** 弓が弦に触れていないときに弓を置いておく弦（いちばん高い弦が先頭でなくてもよい） */
  rest: readonly number[];
}

const f1 = (v: number) => String(Math.round(v * 10) / 10);
const p = (x: number, y: number) => `${f1(x)} ${f1(y)}`;
const polyD = (pts: Pts) => `M${pts.map((q) => p(q[0], q[1])).join('L')}Z`;
const lineD = (pts: Pts) => `M${pts.map((q) => p(q[0], q[1])).join('L')}`;
const circ = (cx: number, cy: number, r: number) =>
  `M${p(cx - r, cy)}a${f1(r)} ${f1(r)} 0 1 0 ${f1(2 * r)} 0a${f1(r)} ${f1(r)} 0 1 0 ${f1(-2 * r)} 0`;
/** Catmull-Rom の曲線（閉じる） */
function crLoop(pts: Pts): string {
  const n = pts.length;
  let d = `M${p(pts[0][0], pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n],
      p1 = pts[i],
      p2 = pts[(i + 1) % n],
      p3 = pts[(i + 2) % n];
    d += `C${p(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)} ${p(p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)} ${p(p2[0], p2[1])}`;
  }
  return `${d}Z`;
}
function mk<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
  parent?: Element,
): SVGElementTagNameMap[K] {
  return svgEl(tag, attrs, parent);
}
const setD = (e: SVGElement, d: string) => {
  if (e.getAttribute('d') !== d) e.setAttribute('d', d);
};
/** 弓が弦から離れている度合い（0 = 弦に触れている、1 = 離れている）と、弓の不透明度 */
const liftOf = (v: View) => 1 - Math.min(1, Math.max(0, ...v.c));
const bowOpacity = (v: View, lift: number) => (v.bowing ? 1 - 0.45 * lift : 0.35);

/** 振動する長さ [mm] */
const lenMm = (q: number, n: number) => L0 * 1000 * 2 ** (-(n - OPEN[q]) / 12);
/** 弦ごとの、ひとりで弾く弓の傾き [rad]（駒の側から見た図。G 線の側が左。外側の弦は 9° 余分に傾ける） */
const SINGLE: number[] = (() => {
  const k = 4.4,
    R = [3.4, 4.4, 5.0, 5.8],
    C = STR_U.map((u, i) => [u * k, -BTOP(u) * k - R[i]]),
    pair = (a: number, c: number) => Math.atan2(C[c][1] - C[a][1], C[c][0] - C[a][0]),
    deg = Math.PI / 180,
    p32 = pair(3, 2),
    p21 = pair(2, 1),
    p10 = pair(1, 0);
  return [p10 + 9 * deg, (p21 + p10) / 2, (p32 + p21) / 2, p32 - 9 * deg];
})();
/** 弦の触れ方から弓の傾き [rad]（触れている弦の傾きの重みつき平均） */
export function bowAngle(c: readonly number[], last: number): number {
  let s = 0,
    w = 0;
  for (let q = 0; q < 4; q++) {
    s += c[q] * SINGLE[q];
    w += c[q];
  }
  return w > 0.05 ? s / w : last;
}
/** 段（LEVELS の番号）の弓の傾き [rad] */
export const levelAngle = (lv: number): number =>
  bowAngle(
    [0, 1, 2, 3].map((q) => ((LEVELS[lv].s as readonly number[]).includes(q) ? 1 : 0)),
    0,
  );

export interface FigOpt {
  /** 弦 si の、音の高さ n（MIDI。開放弦なら OPEN[si]）を押さえて弾く。n が null なら押さえる位置は変えない */
  onPress: (si: number, n: number | null) => void;
}

/** 押さえる位置の音の高さ（半音に丸める。駒に近すぎる位置は 2 オクターブ上まで） */
const stopAt = (q: number, lenMmV: number) =>
  OPEN[q] + Math.max(0, Math.min(24, Math.round(12 * Math.log2((L0 * 1000) / Math.max(1, lenMmV)))));

/* ===== 上から見た図: 1 mm を S px、渦巻きが左、E 線が上 ===== */
const S = 1.45,
  CY = 160,
  NUT = 50 + 125 * S,
  BRX = NUT + 328 * S,
  X = (mm: number) => NUT + mm * S,
  yN = STR_NUT.map((d) => CY - d * S),
  yB = STR_U.map((d) => CY - d * S),
  yAt = (i: number, x: number) => yN[i] + ((yB[i] - yN[i]) * (x - NUT)) / (BRX - NUT),
  /** 指板の端（上駒から 270 mm） */
  BOARD_END = X(270),
  /** 駒からの距離の寸法線の y */
  DIM_Y = 233,
  /** 弓の棹の外の縁までの、弦に触れる点からの距離 [px] */
  BW = 12.5 * S;

/** 弦が糸巻き箱の中で糸巻きに巻き付く点・テールピースに掛かる点 */
const PEG_X = (i: number) => (i <= 1 ? 4.5 : -4.5),
  TAIL_X = [14.3, 4.75, -4.75, -14.3],
  Z_TAIL = -53,
  pegZ = (i: number) => ZN + (PEGS.find((g) => g.s === i) ?? PEGS[0]).d;

type P3 = readonly [number, number, number];
/** 胴の輪郭（弓の影を胴の中だけに出すための切り抜き）の defs */
function bodyClip(pj: (q: P3) => number[], id: string): string {
  const pts = crPts(OUTLINE, 5),
    d = [1, -1].flatMap((s) =>
      (s > 0 ? pts : [...pts].reverse()).map(([m, w]) => pj([s * w, 0, BRIDGE_M - m]) as [number, number]),
    );
  return `<defs><clipPath id="${id}-b"><path d="${polyD(d)}"/></clipPath></defs>`;
}
/** 動かない部分: 弓の影の下に描くもの・上に描くもの・その上に張る弦 */
interface Still {
  below: string;
  above: string;
  str: string;
}
const topUrl = new URL('./bake/top.webp', import.meta.url).href,
  topAboveUrl = new URL('./bake/top-above.webp', import.meta.url).href,
  playerUrl = new URL('./bake/player.webp', import.meta.url).href,
  playerAboveUrl = new URL('./bake/player-above.webp', import.meta.url).href;

/** 立体を計算して描いた下絵（bake/bake.ts が作る） */
function baked(defs: string, all: string, above: string, h: number): Omit<Still, 'str'> {
  const im = (u: string) => `<image href="${u}" width="1000" height="${h}"/>`;
  return { below: defs + im(all), above: im(above) };
}
function topStatic(): Still {
  const pj = ([x, , z]: P3) => [BRX - z * S, CY - x * S],
    a = baked(bodyClip(pj, 'vt'), topUrl, topAboveUrl, 320),
    /* 弦の、駒からテールピースまでと、上駒から糸巻きまで（上駒から駒までは振動と一緒に描く） */
    str = strPaths(
      (i) => lineD([[BRX, yB[i]], pj([TAIL_X[i], 0, Z_TAIL])]) + lineD([[NUT, yN[i]], pj([PEG_X(i), 0, pegZ(i)])]),
      SW,
    );
  return { ...a, str };
}

/** 弦の太さ [px]（上から見た図・演奏者の目線の図。0 = E 線） */
const SW = [1.3, 1.8, 2, 2.4];
/** 弦の縁取り（指板の上でも見えるように）と弦の線 */
const strPaths = (d: (i: number) => string, w: readonly number[]): string =>
  [0, 1, 2, 3]
    .map(
      (i) =>
        `<path class="v-sth" style="stroke-width:${w[i] + 1.8}px" d="${d(i)}"/><path class="v-str${i ? ' w' : ''}" style="stroke-width:${w[i]}px" d="${d(i)}"/>`,
    )
    .join('');

/* ===== 演奏者の目線（透視図）: z は弦に沿って駒 0 から上駒 328、x は E 線の側が正、y は上 ===== */
const EYE = [-20, 330, -330],
  TGT = [0, 20, 150],
  ZB = BRIDGE_M,
  ZN = 328,
  YFN = 26,
  YBF = 14,
  RM = [0.6, 0.8, 0.9, 1.0];
type V3 = [number, number, number];
const sub = (a: readonly number[], c: readonly number[]): V3 => [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
const dot = (a: readonly number[], c: readonly number[]) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
const cross = (a: readonly number[], c: readonly number[]): V3 => [
  a[1] * c[2] - a[2] * c[1],
  a[2] * c[0] - a[0] * c[2],
  a[0] * c[1] - a[1] * c[0],
];
const nrm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const FW = nrm(sub(TGT, EYE)),
  RT = nrm(cross([0, 1, 0], FW)),
  UP = cross(FW, RT);
const raw = (P: readonly number[]) => {
  const d = sub(P, EYE),
    z = dot(d, FW);
  return [dot(d, RT) / z, -dot(d, UP) / z, z];
};
const outline3 = (ins: number): V3[] => {
  const pts = outlineIn(ins).map(([m, h]) => [ZB - m, h]);
  return pts
    .map(([z, h]) => [h, 0, z] as V3)
    .concat(
      pts
        .slice()
        .reverse()
        .slice(1)
        .map(([z, h]) => [-h, 0, z] as V3),
    );
};
/* 図の範囲（1000 × 360）に合わせる倍率と位置 */
const PQ = (() => {
  const fit = outline3(0)
    .filter((P) => P[2] >= -80)
    .concat([
      [0, 22, 440],
      [-30, 22, 420],
      [30, 22, 420],
    ])
    .map(raw);
  const minX = Math.min(...fit.map((v) => v[0])),
    maxX = Math.max(...fit.map((v) => v[0])),
    minY = Math.min(...fit.map((v) => v[1])),
    maxY = Math.max(...fit.map((v) => v[1])),
    sc = Math.min(940 / (maxX - minX), 334 / (maxY - minY));
  return { sc, ox: 500 - (sc * (minX + maxX)) / 2, oy: 14 - sc * minY };
})();
const pr = (P: readonly number[]): number[] => {
  const v = raw(P);
  return [PQ.ox + PQ.sc * v[0], PQ.oy + PQ.sc * v[1], v[2]];
};
const line3 = (pts: readonly (readonly number[])[]) =>
  `M${pts.map((P) => p(...(pr(P).slice(0, 2) as [number, number]))).join('L')}`;
/** 演奏者の目線のカメラ（下絵を計算する bake/bake.ts も使う） */
export const PLAYER_CAM = { EYE, FW, RT, UP, PQ };
/** 上から見た図の、1 mm の長さ [px]・駒の x・中心線の y（bake/bake.ts も使う） */
export const TOP_CAM = { S, BRX, CY };
const yBr = (i: number) => YBF + BTOP(STR_U[i]) + RM[i];
/** 弦 i の、駒から z [mm] の点 */
const sAt = (i: number, z: number): V3 => [
  STR_U[i] + ((STR_NUT[i] - STR_U[i]) * z) / ZN,
  yBr(i) + ((YFN + 1 - yBr(i)) * z) / ZN,
  z,
];

function playerStatic(): Still {
  const a = baked(bodyClip(pr, 'vp'), playerUrl, playerAboveUrl, 360),
    str = strPaths(
      (i) =>
        line3([
          [TAIL_X[i], 31, Z_TAIL],
          [STR_U[i], yBr(i), 0],
        ]) +
        line3([
          [STR_NUT[i], YFN + 1, ZN],
          [PEG_X(i), 20, pegZ(i)],
        ]),
      SW,
    );
  return { ...a, str };
}

/* ===== 駒の側から見た図: 1 mm を 4.4 px、G 線が左 ===== */
const BK = 4.4,
  BCX = 220,
  BYB = 262,
  /** 弦の断面の半径 [px] */
  BR = [3.4, 4.4, 5.0, 5.8],
  /** 弓が触れる所の、弦の中心 */
  BC = STR_U.map((u, i) => [BCX + u * BK, BYB - BTOP(u) * BK - BR[i]]);

/*
 * ===== 弓の形 [mm]: s は毛の元（毛箱の金具の前の端）から先へ測る長さ、o は毛から棹の側への高さ =====
 * 毛箱・金具・目・ねじは J. A. Lamy の弓の毛箱の横からの写真（Wikimedia Commons「Joseph Alfred Lamy frog.jpg」）、
 * 頭と先の板は J.-J. Millant の弓の頭の写真（同「Violin Bow by Jean-Jacques Millant, Paris, Head.jpg」）の輪郭を
 * なぞった（金具の長さを 10 mm、頭の棹の太さを約 5 mm として mm に直した）。毛の長さは 650 mm。
 * 棹は元で毛から 25 mm、中ほど（元から 360 mm）で最も近づいて 10 mm、頭の手前で 21.5 mm（反り）
 */
const HAIR_MM = HAIR * 1000,
  /** 棹の中心の高さ */
  stickO = (s: number) =>
    s <= 0 ? 25 : s < 360 ? 10 + 15 * ((360 - s) / 360) ** 2 : 10 + 11.5 * ((Math.min(s, 645) - 360) / 285) ** 2,
  /** 棹の太さの半分（元 4.2 → 頭 2.45） */
  stickR = (s: number) => 4.2 - 1.75 * Math.min(1, Math.max(0, s / 645)),
  /** 横から見た毛箱: 親指を掛ける前の突き出し・のど（切り欠き）・後ろの丸み（s, o） */
  FROG_SIDE: Pts = [
    [-1, 21.2],
    [-1.7, 19.7],
    [-4.6, 18.5],
    [-9.2, 17.4],
    [-12.6, 15.9],
    [-14.7, 13.3],
    [-15.2, 10.2],
    [-14.3, 7.6],
    [-12.3, 5.8],
    [-10, 5.1],
    [-10, -1.4],
    [-47.6, -1.4],
    [-49.6, -0.9],
    [-50.7, 1.4],
    [-51, 6],
    [-51, 16],
    [-50.5, 19.8],
    [-49.4, 21.2],
  ],
  /** 毛箱の後ろの金具（かかと）と、下の面の金具（毛の側） */
  HEEL_SIDE: Pts = [
    [-48.8, -1.4],
    [-49.6, -0.9],
    [-50.7, 1.4],
    [-51, 6],
    [-51, 16],
    [-50.5, 19.8],
    [-49.4, 21.2],
    [-48.6, 21.2],
    [-49.3, 19.6],
    [-49.2, 16],
    [-49.2, 6],
    [-48.9, 1.6],
    [-48.1, -0.1],
  ],
  SLIDE_SIDE: Pts = [
    [-10, -1.4],
    [-48.6, -1.4],
    [-48.1, 0.1],
    [-10, 0.1],
  ],
  FERRULE_SIDE: Pts = [
    [-0.2, -1.6],
    [0.4, 1.4],
    [0, 4.5],
    [-10, 5.2],
    [-10, -1.6],
  ],
  /** 毛箱の目（貝）の中心と半径。まわりに銀の輪 */
  FROG_EYE = [-33.5, 10.2, 3],
  EYE_RING = 0.9,
  HEAD_SIDE: Pts = [
    [650, 0],
    [649.8, 8.9],
    [648.9, 15.6],
    [645, 19],
    [641, 23.8],
    [647.8, 24.4],
    [654.4, 25.3],
    [659.6, 25.1],
    [661.6, 20],
    [664.4, 14.4],
    [668.9, 10],
    [673.3, 7.6],
    [675.8, 6.4],
    [674.4, 4.4],
    [667.8, 2.2],
    [660, 0.7],
  ],
  BUTTON = [-87, -65.5],
  /**
   * ねじ（三つ割りのボタン）: 棹の側から銀の輪・黒檀・銀の輪・黒檀の端（丸める）。[始め, 終わり, 半径, 部品]。
   * 半径は棹（元 4.2 mm）より少し太い
   */
  BUTTON_PARTS: [number, number, number, 'm' | 'e'][] = [
    [-68.6, -65.5, 4.55, 'm'],
    [-80.4, -68.6, 4.4, 'e'],
    [-82.8, -80.4, 4.55, 'm'],
    [-87, -82.8, 4.3, 'e'],
  ],
  /** 握りの革と巻き線の範囲 */
  GRIP = [0, 25],
  WIND = [25, 100],
  /** 弓の中ほどのマークと、5 cm ごとの目盛り（元から。弓が長さの向きに動くのが見えるように） */
  MID = HAIR_MM / 2,
  TICKS = [50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600];

export type FigMode = 'blur' | 'slow';

/** 弓の部品の描き分け（上から見た図と演奏者の目線の図で同じ） */
const BOW_PARTS: [string, string][] = [
  ['hairS', 'vn-hairs'],
  ['hair', 'v-hair'],
  ['hairF', 'vn-hairf'],
  ['ticks', 'v-tick'],
  ['stick', 'v-stick'],
  ['stickM', 'vn-stickm'],
  ['stickH', 'vn-stickh'],
  ['wind', 'v-wind'],
  ['windH', 'vn-windh'],
  ['windL', 'v-windl'],
  ['grip', 'v-grip'],
  ['gripH', 'vn-griph'],
  ['button', 'v-frog'],
  ['buttonM', 'v-ferrule'],
  ['frog', 'v-frog'],
  ['frogH', 'vn-frogh'],
  ['slide', 'v-ferrule'],
  ['heel', 'v-ferrule'],
  ['eyeR', 'v-ferrule'],
  ['eye', 'v-eye'],
  ['ferrule', 'v-ferrule'],
  ['ferruleH', 'vn-windh'],
  ['head', 'v-stick'],
  ['headH', 'vn-stickm'],
  ['plate', 'v-plate'],
  ['mid', 'v-mk'],
];

/** 弦の切り口: 鋼の芯と、巻弦では外側の巻き線 */
const cutString = (x: number, y: number, r: number, wound: boolean): string => {
  const c = (dx: number, dy: number, q: number, col: string) =>
    `<circle cx="${f1(x + dx)}" cy="${f1(y + dy)}" r="${f1(q)}" fill="${col}"/>`;
  return (
    c(0, 0, r + 0.9, '#1c100a') +
    c(0, 0, r, wound ? '#8e959a' : '#c3c9cc') +
    c(-0.18 * r, -0.22 * r, r * 0.72, wound ? '#c6ccd0' : '#eef1f2') +
    (wound ? c(0, 0, r * 0.5, '#5d5148') + c(0, 0, r * 0.36, '#d9c9a4') : '')
  );
};
/** 駒の側から見た図の動かない部分: 表板の切り口と、厚みのある駒 */
function frontStill(): string {
  const at =
      (dx: number, dy: number) =>
      ([u, v]: number[]) => [BCX + u * BK + dx, BYB - v * BK + dy],
    shape = (dx: number, dy: number) => polyD(BRIDGE.map(at(dx, dy))) + crLoop(HEART.map(at(dx, dy))),
    rnd = mulberry32(3);
  let fl = '';
  /* メイプルの柾目に出る短い斑 */
  for (let i = 0; i < 150; i++) {
    const u = -22 + 44 * rnd(),
      v = 1 + 31 * rnd(),
      q = at(0, 0)([u, v]);
    fl += `M${p(q[0], q[1])}l${f1(5 + 9 * rnd())} ${f1(1.6 * (rnd() - 0.5))}`;
  }
  const arc = lineD(Array.from({ length: 23 }, (_, i) => at(0, 1)([-22 + 2 * i, BTOP(-22 + 2 * i)])));
  return (
    `<defs><clipPath id="vb-c"><path clip-rule="evenodd" d="${shape(0, 0)}"/></clipPath><linearGradient id="vb-g" x2=".25" y2="1"><stop offset="0" stop-color="#dcc498"/><stop offset=".55" stop-color="#c6a87b"/><stop offset="1" stop-color="#ae8d5c"/></linearGradient></defs>` +
    /* 表板: ニスの面と、その下のスプルースの切り口 */
    '<path fill="#a06333" d="M0 266Q220 252 440 266V272H0Z"/><path fill="#d2a870" d="M0 270.5Q220 257 440 270.5V273H0Z"/><path fill="none" stroke="#5c2b10" stroke-width="1.6" d="M0 266Q220 252 440 266"/>' +
    /* 厚み（奥の面）→ 手前の面 */
    `<path fill="#735830" fill-rule="evenodd" d="${shape(5, -3.4)}"/><path fill="#8f7345" fill-rule="evenodd" d="${shape(2.6, -1.8)}"/>` +
    `<path fill="url(#vb-g)" fill-rule="evenodd" stroke="#5e4018" stroke-width="1.4" stroke-linejoin="round" d="${shape(0, 0)}"/>` +
    `<path clip-path="url(#vb-c)" fill="none" stroke="#8a6838" stroke-width="1.3" stroke-linecap="round" opacity=".42" d="${fl}"/>` +
    `<path fill="none" stroke="#efe0bd" stroke-width="2" d="${arc}"/>`
  );
}
/** 動かない部分と、その間に挟む弓の影を svg に入れ、影の path を返す */
function still(svg: SVGSVGElement, a: Still, id: string): SVGElement {
  mk('g', { class: 'vn-art' }, svg).innerHTML = a.below;
  const s = mk('path', { class: 'vn-bowsh' }, mk('g', { 'clip-path': `url(#${id}-b)` }, svg));
  mk('g', { class: 'vn-art' }, svg).innerHTML = a.above;
  mk('g', {}, svg).innerHTML = a.str;
  return s;
}

export class ViolinFigure {
  private readonly top: Record<string, SVGElement>;
  private readonly pl: Record<string, SVGElement>;
  private readonly br: Record<string, SVGElement>;
  private readonly bowT: Record<string, SVGElement>;
  private readonly bowP: Record<string, SVGElement>;
  private mode: FigMode = 'blur';
  private exag = 1;
  private slow = 50;
  private ang = SINGLE[1];

  constructor(
    private readonly svgTop: SVGSVGElement,
    private readonly svgPl: SVGSVGElement,
    svgBr: SVGSVGElement,
    private readonly opt: FigOpt,
  ) {
    /* 上から見た図 */
    const T: Record<string, SVGElement> = {};
    T.bowS = still(svgTop, topStatic(), 'vt');
    /* 上駒から駒までの弦（振れている間は、振動の範囲・形が弦の代わり） */
    for (let q = 0; q < 4; q++) {
      T[`h${q}`] = mk('path', { class: 'v-sth', style: `stroke-width:${SW[q] + 1.8}px` }, svgTop);
      T[`s${q}`] = mk('path', { class: q ? 'v-str w' : 'v-str', style: `stroke-width:${SW[q]}px` }, svgTop);
    }
    T.vibE = mk('path', { class: 'vn-vibe' }, svgTop);
    T.vib = mk('path', { class: 'v-band' }, svgTop);
    T.env = mk('path', { class: 'v-env' }, svgTop);
    T.bow = mk('g', {}, svgTop);
    this.bowT = Object.fromEntries(BOW_PARTS.map(([k, c]) => [k, mk('path', { class: c }, T.bow)]));
    T.fing = mk('path', { class: 'v-f' }, svgTop);
    T.lbF = mk('text', { class: 'lb2', y: 15, 'text-anchor': 'end' }, svgTop);
    T.lbF.textContent = '元（毛箱） ↑';
    T.lbT = mk('text', { class: 'lb2', y: 312, 'text-anchor': 'end' }, svgTop);
    T.lbT.textContent = '先 ↓';
    T.arrowE = mk('path', { class: 'vn-are' }, svgTop);
    T.arrow = mk('path', { class: 'v-ar' }, svgTop);
    T.lv = mk('text', { class: 'lb3', y: 31, 'text-anchor': 'end' }, svgTop);
    T.dimE = mk('path', { class: 'vn-dime' }, svgTop);
    T.dimL = mk('path', { class: 'v-dim' }, svgTop);
    T.dimA = mk('path', { class: 'v-dima' }, svgTop);
    T.dimT = mk('text', { class: 'on', y: DIM_Y + 4, 'text-anchor': 'end' }, svgTop);
    this.top = T;
    /* 演奏者の目線 */
    const P: Record<string, SVGElement> = {};
    P.bowS = still(svgPl, playerStatic(), 'vp');
    for (let q = 0; q < 4; q++) {
      P[`h${q}`] = mk('path', { class: 'v-sth', style: `stroke-width:${SW[q] + 1.8}px` }, svgPl);
      P[`s${q}`] = mk('path', { class: q ? 'v-str w' : 'v-str', style: `stroke-width:${SW[q]}px` }, svgPl);
    }
    P.vibE = mk('path', { class: 'vn-vibe' }, svgPl);
    P.vib = mk('path', { class: 'v-band' }, svgPl);
    P.bow = mk('g', {}, svgPl);
    this.bowP = Object.fromEntries(BOW_PARTS.map(([k, c]) => [k, mk('path', { class: c }, P.bow)]));
    P.fing = mk('path', { class: 'v-f' }, svgPl);
    P.arrowE = mk('path', { class: 'vn-are' }, svgPl);
    P.arrow = mk('path', { class: 'v-ar' }, svgPl);
    P.lv = mk('text', { class: 'lb3 hl', 'text-anchor': 'middle' }, svgPl);
    const cap = mk('text', { class: 'lb2 hl', x: 984, y: 350, 'text-anchor': 'end' }, svgPl);
    cap.textContent = '演奏者の目の位置から';
    this.pl = P;
    /* 駒の側から */
    const B: Record<string, SVGElement> = {};
    mk('g', { class: 'vn-art' }, svgBr).innerHTML = frontStill();
    B.ghost = mk('path', { class: 'v-ghost', d: this.ghosts() }, svgBr);
    B.ring = mk('path', { class: 'v-on' }, svgBr);
    mk('g', {}, svgBr).innerHTML = BC.map(([x, y], i) => cutString(x, y, BR[i], i > 0)).join('');
    B.hairO = mk('path', { class: 'v-hair-o' }, svgBr);
    B.hairL = mk('path', { class: 'v-hair-l' }, svgBr);
    B.stick = mk('path', { class: 'v-stick-l' }, svgBr);
    B.stickM = mk('path', { class: 'v-stick-l m' }, svgBr);
    B.stickH = mk('path', { class: 'v-stick-l h' }, svgBr);
    B.fArrowE = mk('path', { class: 'vn-are' }, svgBr);
    B.vArrowE = mk('path', { class: 'vn-are' }, svgBr);
    B.fArrow = mk('path', { class: 'v-ar' }, svgBr);
    B.vArrow = mk('path', { class: 'v-ar' }, svgBr);
    B.name = mk('text', { class: 'lbbig hl', x: 14, y: 32 }, svgBr);
    B.angle = mk('text', { class: 'lb3 hl', x: 426, y: 32, 'text-anchor': 'end' }, svgBr);
    ['E', 'A', 'D', 'G'].forEach((nm, i) => {
      const t = mk(
        'text',
        { class: 'lb3 vn-wd', x: f1(BC[i][0]), y: f1(BC[i][1] + BR[i] + 19), 'text-anchor': 'middle' },
        svgBr,
      );
      t.textContent = nm;
    });
    this.br = B;
    this.bindTop();
    this.bindPlayer();
  }

  setMode(m: FigMode): void {
    this.mode = m;
    this.top.vib.setAttribute('class', m === 'slow' ? 'v-shape' : 'v-band');
    this.pl.vib.setAttribute('class', m === 'slow' ? 'v-shape' : 'v-band');
  }
  setExag(x: number): void {
    this.exag = x;
  }
  setSlow(k: number): void {
    this.slow = k;
  }

  /** 7 段の弓の線（薄い点線） */
  private ghosts(): string {
    let d = '';
    for (let l = 0; l < 7; l++) {
      const c = this.contact(levelAngle(l), LEVELS[l].s as readonly number[]);
      d += this.seg(c, 40, 400, 0);
    }
    return d;
  }
  /** 駒の側から見た図の、傾き th の弓が弦 ss に触れる点（毛の中心）と向き */
  private contact(th: number, ss: readonly number[]) {
    const nx = Math.sin(th),
      ny = -Math.cos(th),
      cps = ss.map((i) => [BC[i][0] + nx * (BR[i] + 3.5), BC[i][1] + ny * (BR[i] + 3.5)]);
    return {
      ux: Math.cos(th),
      uy: Math.sin(th),
      nx,
      ny,
      x: cps.reduce((s, c) => s + c[0], 0) / cps.length,
      y: cps.reduce((s, c) => s + c[1], 0) / cps.length,
    };
  }
  private seg(c: ReturnType<ViolinFigure['contact']>, xa: number, xb: number, off: number): string {
    const t0 = (xa - c.x) / c.ux,
      t1 = (xb - c.x) / c.ux;
    return `M${p(c.x + c.ux * t0 + c.nx * off, c.y + c.uy * t0 + c.ny * off)}L${p(c.x + c.ux * t1 + c.nx * off, c.y + c.uy * t1 + c.ny * off)}`;
  }

  /** 上から見た図を押したとき: 近い弦を、その位置で押さえて弾く */
  private bindTop(): void {
    this.svgTop.addEventListener('pointerdown', (e) => {
      const pt = this.local(this.svgTop, e);
      if (!pt || pt[0] < NUT - 8 || pt[0] > BRX) return;
      let best = -1,
        bd = 1e9;
      for (let i = 0; i < 4; i++) {
        const d = Math.abs(yAt(i, pt[0]) - pt[1]);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (best < 0 || bd > 14) return;
      e.preventDefault();
      this.opt.onPress(best, pt[0] <= BOARD_END ? stopAt(best, (BRX - Math.max(NUT, pt[0])) / S) : null);
    });
  }
  /** 演奏者の目線の図を押したとき: 弦の上の、画面で最も近い点を探す */
  private bindPlayer(): void {
    this.svgPl.addEventListener('pointerdown', (e) => {
      const pt = this.local(this.svgPl, e);
      if (!pt) return;
      let best = -1,
        bz = 0,
        bd = 1e9;
      for (let i = 0; i < 4; i++)
        for (let z = 0; z <= ZN; z += 2) {
          const v = pr(sAt(i, z)),
            d = Math.hypot(v[0] - pt[0], v[1] - pt[1]);
          if (d < bd) {
            bd = d;
            best = i;
            bz = z;
          }
        }
      if (best < 0 || bd > 10) return;
      e.preventDefault();
      this.opt.onPress(best, bz >= ZN - 270 ? stopAt(best, bz) : null);
    });
  }
  private local(svg: SVGSVGElement, e: PointerEvent): number[] | null {
    return svgXY(svg, e);
  }

  /** 表示を描き直す。t は時刻 [s]（スローの動きに使う） */
  draw(v: View, t: number, showTop: boolean): void {
    this.ang = v.c.some((c) => c > 0.05)
      ? bowAngle(v.c, this.ang)
      : bowAngle(
          [0, 1, 2, 3].map((q) => (v.rest.includes(q) ? 1 : 0)),
          this.ang,
        );
    if (showTop) this.drawTop(v, t);
    else this.drawPlayer(v, t);
    this.drawBridge(v);
  }

  /** 弦 q の振れの形（u は指 0 → 駒 1）。スローでは角が往復する Helmholtz の形、残像では振れる範囲 */
  private shape(a: number, f0: number, t: number): { band: (u: number) => number; corner: number | null } {
    if (this.mode === 'slow') {
      const ph = ((((f0 * t) / this.slow) % 1) + 1) % 1,
        /* 角は前半で駒から指へ（上側）、後半で指から駒へ（下側） */
        u = ph < 0.5 ? 1 - 2 * ph : 2 * ph - 1,
        sg = ph < 0.5 ? 1 : -1;
      return { band: (x) => 4 * x * (1 - x) * a, corner: sg * u };
    }
    return { band: (x) => 4 * x * (1 - x) * a, corner: null };
  }

  /**
   * 弓を描く。at(s, o, dz) は弓の上の点（s: 毛の元から先へ [mm]、o: 毛から棹の側への高さ [mm]、dz: 毛の幅の向き [mm]）の
   * 図の上の位置。上から見た図では o を横（棹は渦巻きの側へ傾けて持つ）、演奏者の目線では高さとして描く
   */
  private drawBow(B: Record<string, SVGElement>, at: (s: number, o: number, dz: number) => number[], top: boolean) {
    const P = (s: number, o: number, dz = 0) => {
        const q = at(s, o, dz);
        return p(q[0], q[1]);
      },
      poly = (pts: number[][]) => `M${pts.map(([s, o, dz]) => P(s, o, dz ?? 0)).join('L')}Z`,
      /* 棹の中心の高さ（上から見た図では、毛から渦巻きの側への横のずれ） */
      oc = (s: number) => (top ? -7.5 : stickO(s)),
      /* 棹に沿う細長い面。k0・k1 は棹の太さの中での端の位置（−1〜1。1 が光の当たる側） */
      stickBand = (s0: number, s1: number, extra: number, k0 = -1, k1 = 1) => {
        const up: number[][] = [],
          dn: number[][] = [];
        for (let k = 0; k <= 12; k++) {
          const s = s0 + ((s1 - s0) * k) / 12;
          up.push([s, oc(s) + (stickR(s) + extra) * k1]);
          dn.push([s, oc(s) + (stickR(s) + extra) * k0]);
        }
        return poly(up.concat(dn.reverse()));
      },
      HW = 5.5;
    setD(
      B.hair,
      top
        ? poly([
            [0, -HW + 0.5],
            [HAIR_MM, -HW + 0.5],
            [HAIR_MM, HW - 0.5],
            [0, HW - 0.5],
          ])
        : poly([
            [0, 0, -HW],
            [HAIR_MM, 0, -HW],
            [HAIR_MM, 0, HW],
            [0, 0, HW],
          ]),
    );
    setD(
      B.ticks,
      TICKS.map((s) => (top ? `M${P(s, -HW + 0.5)}L${P(s, HW - 0.5)}` : `M${P(s, 0, -HW)}L${P(s, 0, HW)}`)).join(''),
    );
    /* 毛の束の筋と、弦に近い側の縁の影 */
    const hairAt = (w: number, a = 0, b = HAIR_MM) => (top ? `M${P(a, w)}L${P(b, w)}` : `M${P(a, 0, w)}L${P(b, 0, w)}`);
    setD(B.hairF, [-3.4, -1.7, 0, 1.6, 3.3].map((w) => hairAt(w)).join(''));
    setD(B.hairS, hairAt(top ? HW - 0.5 : -HW));
    setD(B.stick, stickBand(BUTTON[1], 646, 0));
    setD(B.stickM, stickBand(BUTTON[1], 646, 0, -0.35, 0.85));
    setD(B.stickH, stickBand(BUTTON[1], 646, 0, 0.22, 0.52));
    setD(B.windH, stickBand(WIND[0], WIND[1], 0.5, 0, 0.6));
    setD(B.gripH, stickBand(GRIP[0], GRIP[1], 1, 0.05, 0.5));
    setD(B.wind, stickBand(WIND[0], WIND[1], 0.5));
    setD(B.grip, stickBand(GRIP[0], GRIP[1], 1));
    /* ねじ: 筒形の面。黒檀の端は後ろを丸める */
    const band = (s0: number, s1: number, r: number, round: boolean) => {
      const up: number[][] = [],
        dn: number[][] = [];
      for (let k = 0; k <= 8; k++) {
        const s = s0 + ((s1 - s0) * k) / 8,
          rr = round ? r * Math.sqrt(Math.max(0.15, 1 - (Math.max(0, s0 + 1.6 - s) / 1.6) ** 2)) : r;
        up.push([s, oc(s) + rr]);
        dn.push([s, oc(s) - rr]);
      }
      return poly(up.concat(dn.reverse()));
    };
    setD(
      B.button,
      BUTTON_PARTS.filter((b) => b[3] === 'e')
        .map((b) => band(b[0], b[1], b[2], b[0] === BUTTON[0]))
        .join(''),
    );
    setD(
      B.buttonM,
      BUTTON_PARTS.filter((b) => b[3] === 'm')
        .map((b) => band(b[0], b[1], b[2], false))
        .join(''),
    );
    /* 巻き線の筋（3 mm ごと） */
    let wl = '';
    for (let s = WIND[0] + 3; s < WIND[1] - 1; s += 3)
      wl += `M${P(s, oc(s) + stickR(s) + 0.5)}L${P(s + 0.8, oc(s) - stickR(s) - 0.5)}`;
    setD(B.windL, wl);
    if (top) {
      /*
       * 上から: 毛箱（幅 13 mm）は棹と毛の下に、頭は先の端に。目は毛箱の横の面にあるので見えない。
       * 棹を渦巻きの側へ傾けて持つので、毛箱と頭は棹の側へ寄って見える
       */
      setD(
        B.frog,
        poly([
          [-0.8, -10],
          [-0.8, 3],
          [-48, 3],
          [-50.2, 1],
          [-50.2, -8],
          [-48, -10],
        ]),
      );
      setD(
        B.ferrule,
        poly([
          [0, -5.5],
          [0, 5.5],
          [-10, 5.5],
          [-10, -5.5],
        ]),
      );
      setD(
        B.frogH,
        poly([
          [-11, -8.4],
          [-11, -6.2],
          [-47.5, -6.2],
          [-47.5, -8.4],
        ]),
      );
      setD(
        B.ferruleH,
        poly([
          [-0.6, -3.6],
          [-0.6, -1.2],
          [-9.4, -1.2],
          [-9.4, -3.6],
        ]),
      );
      setD(
        B.headH,
        poly([
          [647, -7.6],
          [660, -5.6],
          [673, -3],
          [673, -0.6],
          [660, -0.8],
          [648, -3.4],
        ]),
      );
      setD(B.eye, '');
      setD(B.eyeR, '');
      setD(B.slide, '');
      setD(
        B.heel,
        poly([
          [-48.4, -10],
          [-48.4, 3],
          [-50.2, 3],
          [-50.2, -10],
        ]),
      );
      setD(
        B.head,
        poly([
          [645, -9.9],
          [660, -8],
          [675.8, -4.5],
          [675.8, 1.5],
          [662, 5],
          [650, 5],
        ]),
      );
      setD(B.plate, '');
    } else {
      setD(B.frog, poly(FROG_SIDE));
      setD(B.ferrule, poly(FERRULE_SIDE));
      setD(B.heel, poly(HEEL_SIDE));
      setD(B.slide, poly(SLIDE_SIDE));
      const e = at(FROG_EYE[0], FROG_EYE[1], 0),
        r = Math.hypot(
          ...at(FROG_EYE[0] + FROG_EYE[2], FROG_EYE[1], 0)
            .map((x, i) => x - e[i])
            .slice(0, 2),
        );
      setD(B.eyeR, circ(e[0], e[1], r * (1 + EYE_RING / FROG_EYE[2])));
      setD(B.eye, circ(e[0], e[1], r));
      setD(B.head, poly(HEAD_SIDE));
      setD(
        B.headH,
        poly([
          [645, 22.6],
          [655, 23.6],
          [658.4, 22.8],
          [660.4, 17.6],
          [664.4, 11.6],
          [668, 8.4],
          [660, 9.6],
          [655.4, 15.4],
          [652.4, 19.6],
        ]),
      );
      setD(
        B.frogH,
        poly([
          [-19, 18.4],
          [-46.6, 18.4],
          [-46.6, 16.2],
          [-19.4, 16.2],
        ]),
      );
      setD(
        B.ferruleH,
        poly([
          [-0.6, 2.6],
          [-0.8, 0.9],
          [-10, 0.9],
          [-10, 2.6],
        ]),
      );
      setD(B.plate, `M${P(675.6, 6.6)}L${P(674.2, 4.6)}L${P(667.8, 2.4)}L${P(660, 0.9)}`);
    }
    /* 弓の中ほどのマーク（棹の上のひし形） */
    const m = oc(MID),
      mr = stickR(MID) + 2.2;
    setD(
      B.mid,
      poly([
        [MID - 8, m],
        [MID, m + mr],
        [MID + 8, m],
        [MID, m - mr],
      ]),
    );
  }

  private drawTop(v: View, t: number): void {
    const T = this.top,
      /* 弓は、いちばん高い触れている弦の弓の位置に置く */
      xc = BRX - v.xb * S;
    let vib = '',
      env = '',
      fing = '';
    for (let q = 0; q < 4; q++) {
      const len = lenMm(q, v.n[q]),
        xf = Math.max(NUT, BRX - len * S),
        stopped = v.n[q] - OPEN[q] > 0.05,
        ampPx = ((v.a[q] * 1000 * S * this.exag) / 2) * (v.c[q] > 0 || v.a[q] > 1e-6 ? 1 : 0),
        f0 = (440 * 2 ** ((OPEN[q] - 69) / 12) * L0 * 1000) / len,
        /* 振れている間は、上駒から指までだけ弦を描く（指から駒までは振動の範囲・形） */
        sd =
          ampPx < 0.15
            ? `M${p(NUT, yN[q])}L${p(BRX, yB[q])}`
            : xf > NUT + 0.5
              ? `M${p(NUT, yN[q])}L${p(xf, yAt(q, xf))}`
              : '';
      setD(T[`h${q}`], sd);
      setD(T[`s${q}`], sd);
      if (stopped && (v.c[q] > 0.3 || v.a[q] > 2e-6)) fing += circ(xf, yAt(q, xf), 6);
      if (ampPx < 0.15) continue;
      const sh = this.shape(ampPx, f0, t),
        xs = (u: number) => xf + (BRX - xf) * u,
        ys = (u: number) => yAt(q, xs(u)),
        us: number[] = [];
      for (let k = 0; k <= 24; k++) us.push(k / 24);
      if (sh.corner !== null) {
        const u = Math.abs(sh.corner),
          y = ys(u) - Math.sign(sh.corner) * sh.band(u);
        vib += `M${p(xf, ys(0))}L${p(xs(u), y)}L${p(BRX, ys(1))}`;
        env += `M${us.map((u2) => p(xs(u2), ys(u2) - sh.band(u2))).join('L')}M${us.map((u2) => p(xs(u2), ys(u2) + sh.band(u2))).join('L')}`;
      } else
        vib += `M${us.map((u2) => p(xs(u2), ys(u2) - sh.band(u2))).join('L')}L${us
          .slice()
          .reverse()
          .map((u2) => p(xs(u2), ys(u2) + sh.band(u2)))
          .join('L')}Z`;
    }
    setD(T.vib, vib);
    setD(T.vibE, vib);
    setD(T.env, env);
    setD(T.fing, fing);
    /*
     * 弓: 弦に触れる点が、毛の元から pos の位置（実際の長さで描く）。元は上（E 線の側）。弓が弦から離れると薄くする。
     * 触れる点の高さは、触れている弦（なければ弓を置いておく弦）の真ん中
     */
    const on = [0, 1, 2, 3].filter((q) => v.c[q] > 0.3),
      ss = on.length ? on : v.rest.length ? v.rest : [this.lead(v)],
      yc = ss.reduce((a, q) => a + yAt(q, xc), 0) / ss.length,
      yF = yc - v.pos * 1000 * S,
      lift = liftOf(v);
    this.drawBow(this.bowT, (s, o) => [xc + o * S, yF + s * S], true);
    /* 弓の影: 光の反対の側へずらす。弓が弦から離れると、影も離れる */
    const sx = (5 + 5 * lift) * S;
    setD(T.bowS, `M${f1(xc - 11.7 * S + sx)} 0H${f1(xc + 5 * S + sx)}V320H${f1(xc - 11.7 * S + sx)}Z`);
    T.bow.style.opacity = String(bowOpacity(v, lift));
    T.bowS.style.opacity = String(bowOpacity(v, lift));
    T.lbF.setAttribute('x', f1(xc - BW - 6));
    T.lbT.setAttribute('x', f1(xc - BW - 6));
    /* 弓の動く向き: 下げ弓は弓が元の側（上）へ動く */
    const down = (v.vb === 0 ? v.dir : v.vb) > 0,
      ax = xc + BW - 2,
      ay0 = down ? 72 : 26,
      ay1 = down ? 26 : 72;
    const arrow = `M${p(ax, ay0)}L${p(ax, ay1)}M${p(ax - 5, ay1 + (down ? 7 : -7))}L${p(ax, ay1)}L${p(ax + 5, ay1 + (down ? 7 : -7))}`;
    setD(T.arrowE, arrow);
    setD(T.arrow, arrow);
    T.lv.setAttribute('x', f1(xc - BW - 6));
    T.lv.textContent = `${down ? '下げ弓' : '上げ弓'} ${Math.abs(v.vb).toFixed(2)} m/s・弓圧 ${v.fb.toFixed(2)} N`;
    setD(T.dimL, `M${f1(xc)} ${DIM_Y - 11}v20M${f1(BRX)} ${DIM_Y - 11}v20`);
    const dim = `M${f1(xc + 1)} ${DIM_Y}H${f1(BRX - 1)}M${f1(xc + 6)} ${DIM_Y - 4}L${f1(xc + 1)} ${DIM_Y}l5 4M${f1(BRX - 6)} ${DIM_Y - 4}L${f1(BRX - 1)} ${DIM_Y}l-5 4`;
    setD(T.dimE, dim);
    setD(T.dimA, dim);
    T.dimT.setAttribute('x', f1(xc - BW - 2));
    T.dimT.innerHTML = `x<tspan font-size="8" dy="2">b</tspan><tspan dy="-2"> ${esc(v.xb.toFixed(1))} mm (β ${v.beta.toFixed(2)})</tspan>`;
  }

  private drawPlayer(v: View, t: number): void {
    const P = this.pl,
      lead = this.lead(v),
      zb = v.xb,
      SC = [0, 1, 2, 3].map((i) => sAt(i, zb)),
      /* 駒の側から見た図は y が下向き、透視図の空間は y が上向きなので、傾きの符号を変える */
      th = -this.ang,
      ux = Math.cos(th),
      uy = Math.sin(th),
      nx = -Math.sin(th),
      ny = Math.cos(th),
      on = [0, 1, 2, 3].filter((q) => v.c[q] > 0.3),
      ss = on.length ? on : v.rest.length ? [...v.rest] : [lead],
      cps = ss.map((i) => [SC[i][0] + nx * (RM[i] + 1.2), SC[i][1] + ny * (RM[i] + 1.2)]),
      Cx = cps.reduce((s, c) => s + c[0], 0) / cps.length,
      Cy = cps.reduce((s, c) => s + c[1], 0) / cps.length,
      /* 弓が弦から離れると、弦から 12 mm 浮かせる */
      lift = liftOf(v),
      B = (tt: number, o: number, dz = 0): V3 => [
        Cx + ux * tt + nx * (o + 12 * lift),
        Cy + uy * tt + ny * (o + 12 * lift),
        zb + dz,
      ];
    let vib = '',
      fing = '';
    for (let q = 0; q < 4; q++) {
      const len = lenMm(q, v.n[q]),
        stopped = v.n[q] - OPEN[q] > 0.05,
        aMm = ((v.a[q] * 1000 * this.exag) / 2) * (v.c[q] > 0 || v.a[q] > 1e-6 ? 1 : 0),
        f0 = (440 * 2 ** ((OPEN[q] - 69) / 12) * L0 * 1000) / len,
        sd = aMm < 0.05 ? line3([sAt(q, ZN), sAt(q, 0)]) : len < ZN - 0.5 ? line3([sAt(q, ZN), sAt(q, len)]) : '';
      setD(P[`h${q}`], sd);
      setD(P[`s${q}`], sd);
      if (stopped && (v.c[q] > 0.3 || v.a[q] > 2e-6)) {
        const fq = pr(sAt(q, len));
        fing += circ(fq[0], fq[1] - 1, 5.5);
      }
      if (aMm < 0.05) continue;
      const sh = this.shape(aMm, f0, t),
        pt = (s: number, side: number) => {
          const z = len * (1 - s),
            base = sAt(q, z),
            a = sh.band(s) * side;
          const r = pr([base[0] + ux * a, base[1] + uy * a, z]);
          return p(r[0], r[1]);
        },
        ssA: number[] = [];
      for (let j = 0; j <= 30; j++) ssA.push(j / 30);
      if (sh.corner !== null) {
        const u = Math.abs(sh.corner);
        vib += `M${pt(0, 0)}L${pt(u, Math.sign(sh.corner))}L${pt(1, 0)}`;
      } else
        vib += `M${ssA.map((s) => pt(s, 1)).join('L')}L${ssA
          .slice()
          .reverse()
          .map((s) => pt(s, -1))
          .join('L')}Z`;
    }
    setD(P.vib, vib);
    setD(P.vibE, vib);
    setD(P.fing, fing);
    /* 弓: 元（毛箱）は演奏者から見て右。弦に触れる点が、毛の元から pos の位置 */
    const tf = v.pos * 1000;
    this.drawBow(this.bowP, (s, o, dz) => pr(B(tf - s, o, dz)), false);
    /* 弓の影: 表板の高さに落とす */
    const shB = (tt: number, dz: number) => {
      const q = B(tt, 0);
      return pr([q[0] - 0.3 * (q[1] - 13), 13, zb + dz - 0.42 * (q[1] - 13)]);
    };
    setD(P.bowS, polyD([shB(-200, -7), shB(200, -7), shB(200, 7), shB(-200, 7)]));
    P.bow.style.opacity = String(bowOpacity(v, lift));
    P.bowS.style.opacity = String(bowOpacity(v, lift));
    /* 下げ弓は、弓が元の側（演奏者から見て右）へ動く */
    const down = (v.vb === 0 ? v.dir : v.vb) > 0,
      sg = down ? 1 : -1,
      /* 矢印と文字は弓の元の側に置く。弓が傾いて図の外へ出るときは、弦の方へ寄せる */
      labelAt = (c: number) => pr(B(c, 50 + 46 * Math.abs(uy))),
      fits = (c: number) => {
        const l = labelAt(c),
          e = pr(B(c + 50, 36));
        return l[1] > 18 && l[0] < 925 && e[0] < 990 && e[1] > 8;
      },
      ac = [200, 180, 160, 140, 120, 100].find(fits) ?? 90,
      a0 = pr(B(ac - 50 * sg, 36)),
      a1 = pr(B(ac + 50 * sg, 36)),
      dx = a1[0] - a0[0],
      dy = a1[1] - a0[1],
      dl = Math.hypot(dx, dy) || 1,
      ex = dx / dl,
      ey = dy / dl;
    const arrow = `M${p(a0[0], a0[1])}L${p(a1[0], a1[1])}M${p(a1[0] - ex * 9 + ey * 6, a1[1] - ey * 9 - ex * 6)}L${p(a1[0], a1[1])}L${p(a1[0] - ex * 9 - ey * 6, a1[1] - ey * 9 + ex * 6)}`;
    setD(P.arrowE, arrow);
    setD(P.arrow, arrow);
    const vq = labelAt(ac);
    P.lv.setAttribute('x', f1(vq[0]));
    P.lv.setAttribute('y', f1(Math.max(18, vq[1])));
    P.lv.textContent = `${down ? '下げ弓' : '上げ弓'} ${Math.abs(v.vb).toFixed(2)} m/s`;
  }

  private drawBridge(v: View): void {
    const B = this.br,
      on = [0, 1, 2, 3].filter((q) => v.c[q] > 0.3),
      lead = this.lead(v),
      cur = this.contact(this.ang, on.length ? on : v.rest.length ? v.rest : [lead]),
      /* 弓が弦から離れると、弦から 16 px 浮かせる */
      lift = liftOf(v),
      up = 16 * lift,
      ax = (tt: number, o: number) => [
        cur.x + cur.ux * tt + cur.nx * (o + up),
        cur.y + cur.uy * tt + cur.ny * (o + up),
      ],
      head = (tip: number[], dx: number, dy: number) =>
        `M${p(tip[0] - dx * 13 + dy * 9, tip[1] - dy * 13 - dx * 9)}L${p(tip[0], tip[1])}L${p(tip[0] - dx * 13 - dy * 9, tip[1] - dy * 13 + dx * 9)}`;
    setD(B.ring, on.map((i) => circ(BC[i][0], BC[i][1], BR[i] + 5)).join(''));
    const line = this.seg(cur, 0, 440, up);
    setD(B.hairO, line);
    setD(B.hairL, line);
    const off = 20;
    setD(B.stick, this.seg(cur, 8, 432, off + up));
    setD(B.stickM, this.seg(cur, 9, 431, off + 0.8 + up));
    setD(B.stickH, this.seg(cur, 10, 430, off + 2 + up));
    const op = bowOpacity(v, lift);
    for (const k of ['hairO', 'hairL', 'stick', 'stickM', 'stickH', 'vArrow', 'vArrowE'])
      B[k].style.opacity = String(op);
    /* 弓圧の矢印は、弓が弦に触れている間だけ */
    B.fArrow.style.opacity = B.fArrowE.style.opacity = String(op * (1 - lift));
    const fT = ax(0, 22),
      fS = ax(0, 56);
    const fd = `M${p(fS[0], fS[1])}L${p(fT[0], fT[1])}${head(fT, -cur.nx, -cur.ny)}`;
    setD(B.fArrow, fd);
    setD(B.fArrowE, fd);
    const down = (v.vb === 0 ? v.dir : v.vb) > 0,
      sg = down ? 1 : -1,
      v0 = ax(-70 * sg, 76),
      v1 = ax(70 * sg, 76);
    const vd = `M${p(v0[0], v0[1])}L${p(v1[0], v1[1])}${head(v1, cur.ux * sg, cur.uy * sg)}`;
    setD(B.vArrow, vd);
    setD(B.vArrowE, vd);
    const names = ['E', 'A', 'D', 'G'],
      ss = on.length ? on : v.rest.length ? [...v.rest].sort((a, b) => a - b) : [lead];
    B.name.textContent =
      ss.length > 1
        ? `${ss
            .map((q) => names[q])
            .reverse()
            .join('・')} の重音`
        : `${names[ss[0]]} 線`;
    const deg = Math.round((this.ang * 180) / Math.PI);
    B.angle.textContent = `傾き ${deg > 0 ? '+' : deg < 0 ? '−' : ''}${Math.abs(deg)}°`;
  }

  /** 弓が触れている弦のうち、いちばん高い弦（なければ弓を置いておく弦のいちばん高い弦） */
  private lead(v: View): number {
    for (let q = 0; q < 4; q++) if (v.c[q] > 0.3) return q;
    return v.rest.length ? Math.min(...v.rest) : 1;
  }
}
