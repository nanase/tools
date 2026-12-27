import { mod, P, r1 } from '../draw';

/* ---------- 核図表の一角（陽子 81〜84・中性子 124〜134）と、トリウム系列の終わり（ポロニウム 216 → 鉛 208） ---------- */
/**
 * 欄の主な崩壊（NUBASE2020）。上の行が Z = 84（Po）、下の行が Z = 81（Tl）、左の列が N = 124。
 * a = α 崩壊、b = β⁻ 崩壊、r = β⁺ 崩壊・電子捕獲、s = 安定
 */
const NC_ROWS = ['aaaaaaaaaaa', 'rrababbbbbb', 'sssbbbbbbbb', 'sbbbbbbbbbb'];
const NC_FILL: Record<string, string> = { a: 'fa', b: 'fb', r: 'fr', s: 'fc' };

/** 欄の並び: 11 列 × 4 行、欄の間隔 8.6・欄の幅 5.4。β⁻ の矢印が斜めに隣り合う欄の間に収まるよう、間を広く取る */
const NC_P = 8.6,
  NC_W = 5.4,
  NC_X0 = 16,
  NC_Y0 = 4;
const ncX = (n: number): number => NC_X0 + (n - 124) * NC_P + NC_W / 2,
  ncY = (z: number): number => NC_Y0 + (84 - z) * NC_P + NC_W / 2;

type Nuc = readonly [number, number];
/** 系列の核種: [Z, N] */
const PO216: Nuc = [84, 132],
  PB212: Nuc = [82, 130],
  BI212: Nuc = [83, 129],
  PO212: Nuc = [84, 128],
  TL208: Nuc = [81, 127],
  PB208: Nuc = [82, 126];

/**
 * 系列の矢印: [元, 先]。α は Z−2・N−2、β⁻ は Z+1・N−1。系列はラドン 220 からポロニウム 216 へ来るが、行を増やさないため描かない。
 * ビスマス 212 で β⁻ 64.06 %（→ ポロニウム 212 → α）と α 35.94 %（→ タリウム 208 → β⁻）に分かれ、鉛 208 で合流する
 */
const NC_EDGES: [Nuc, Nuc][] = [
  [PO216, PB212],
  [PB212, BI212],
  [BI212, PO212],
  [BI212, TL208],
  [PO212, PB208],
  [TL208, PB208],
];

const sq = (x: number, y: number, w: number): string => `M${r1(x - w / 2)} ${r1(y - w / 2)}h${w}v${w}h${-w}Z`;

/**
 * 欄と軸。系列の欄は濃く、ほかの欄は薄く塗る。薄くするのは親の g の opacity で行う（fc は class の opacity を持つため）。
 * ビスマス 212 の欄は、試作の「マス右下の三角形（分岐比が 2 番目の崩壊）」と同じく右下に α の黄の三角形を置き、
 * 面積を α の分岐比 36 % に合わせる（直角を挟む 2 辺 = 欄の幅 × √0.72）。
 * 軸は原点 (10, 40.5) で L 字につなぎ、上に Z、右に N の文字を置く
 */
const NC_CELLS = (() => {
  const on = new Set([PO216, PB212, BI212, PO212, TL208, PB208].map(([z, n]) => `${z},${n}`)),
    dim: Record<string, string> = {},
    lit: Record<string, string> = {};
  NC_ROWS.forEach((row, i) => {
    const z = 84 - i;
    [...row].forEach((ch, j) => {
      const n = 124 + j,
        c = NC_FILL[ch],
        bag = on.has(`${z},${n}`) ? lit : dim;
      bag[c] = (bag[c] ?? '') + sq(ncX(n), ncY(z), NC_W);
    });
  });
  let s = '<g opacity=".4">';
  for (const [c, d] of Object.entries(dim)) s += P(c, d);
  s += '</g>';
  for (const [c, d] of Object.entries(lit)) s += P(c, d);
  const leg = r1(NC_W * Math.sqrt(0.72)),
    bx = r1(ncX(BI212[1]) + NC_W / 2),
    by = r1(ncY(BI212[0]) + NC_W / 2);
  s += P('fa', `M${bx} ${by}h${-leg}L${bx} ${r1(by - leg)}Z`);
  return (
    s +
    P('c t', 'M10 40.5V7.5M10 40.5H104') +
    P('fc', 'M10 4L8 7.5H12ZM107.5 40.5L104 38.5V42.5Z') +
    P('c', 'M1.5 4H6L1.5 8.5H6M109 43.5V37.5L114 43.5V37.5')
  );
})();

/**
 * 崩壊の矢印。欄の角の外で始まり、行き先の欄の角の手前で止める（欄の色を削らない）。
 * α の矢印は途中の欄の上を通るので、背景色で縁取る。枠線より後に描き、枠線が矢じりに重ならないようにする
 */
const NC_ARROWS = (() => {
  const corner = (NC_W / 2) * Math.SQRT2 + 0.2;
  let s = '';
  for (const [[za, na], [zb, nb]] of NC_EDGES) {
    const alpha = zb < za,
      ax = ncX(na),
      ay = ncY(za),
      bx = ncX(nb),
      by = ncY(zb),
      L = Math.hypot(bx - ax, by - ay),
      ux = (bx - ax) / L,
      uy = (by - ay) / L,
      hl = alpha ? 3.2 : 2.4,
      hw = alpha ? 2.2 : 1.8,
      sx = ax + ux * corner,
      sy = ay + uy * corner,
      tx = bx - ux * corner,
      ty = by - uy * corner,
      ex = tx - ux * hl,
      ey = ty - uy * hl,
      line = `M${r1(sx)} ${r1(sy)}L${r1(ex)} ${r1(ey)}`,
      head = `M${r1(tx)} ${r1(ty)}L${r1(ex - uy * hw)} ${r1(ey + ux * hw)}L${r1(ex + uy * hw)} ${r1(ey - ux * hw)}Z`;
    s += (alpha ? P('hl', line) : '') + P(alpha ? 'a' : 'b', line) + P(alpha ? 'fa' : 'fb', head);
  }
  return s;
})();

/** いる欄の橙の枠線 */
const frame = (b: Nuc, op = 1): string =>
  P('kr', sq(ncX(b[1]), ncY(b[0]), NC_W + 1.6), op < 1 ? ` opacity="${op}"` : '');

/** 粒子（背景色の縁付き）。r は半径、op は不透明度 */
function dot(x: number, y: number, r: number, op = 1): string {
  const body = `<circle class="hd" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r + 0.8)}"/><circle class="ka" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/>`;
  return op < 1 ? `<g opacity="${op}">${body}</g>` : body;
}

/** 粒子の半径。分かれたあとは面積を分岐比に合わせる（√0.64・√0.36） */
const R = 2,
  R_BM = R * Math.sqrt(0.6405),
  R_A = R * Math.sqrt(0.3594);

/**
 * 時間はミリ秒の整数で数える（同じ位相の時刻で、浮動小数点の誤差により段の境目の判定が変わらないように）。
 * 1 段 800 ms: 欄にとどまる 350 ms + 次の欄へ移る 450 ms。4 段で鉛 208 に着く（3200 ms）。
 * 鉛 208 で 300 ms とどまり、400 ms かけて鉛 208 のマークを消しながらポロニウム 216 のマークを出し、100 ms とどまる
 */
const STEP = 800,
  STAY = 350,
  MOVE = 450,
  LOOP = 4000;

export const loop = LOOP / 1000;

/** 元 a から先 b へ、進み具合 e（0〜1）の位置 */
const at = (a: Nuc, b: Nuc, e: number): [number, number] => [
  ncX(a[1]) + (ncX(b[1]) - ncX(a[1])) * e,
  ncY(a[0]) + (ncY(b[0]) - ncY(a[0])) * e,
];

/* 核図表の一角に、トリウム系列のポロニウム 216 から鉛 208 までを矢印でつなぐ。ビスマス 212 で β⁻ 64 % と α 36 % の
   2 つの道に分かれ、鉛 208 で合流する平行四辺形になる。ビスマス 212 の欄の右下の黄の三角形が α の割合を表す。
   乗せると粒子が矢印に沿って移り、ビスマス 212 で面積 64 : 36 の 2 つの粒に分かれて両方の道を進み、鉛 208 で
   1 つに戻る。着いた欄を橙の枠線で囲み、移る間は枠線を消す（4 秒） */
export function art(t: number): string {
  const ms = mod(Math.round(t * 1000), LOOP);
  if (ms >= 4 * STEP) {
    const f = Math.min(400, Math.max(0, ms - 3500)) / 400,
      a = Math.round((1 - f) * 100) / 100,
      b = Math.round(f * 100) / 100;
    return (
      NC_CELLS +
      (a > 0 ? frame(PB208, a) : '') +
      (b > 0 ? frame(PO216, b) : '') +
      NC_ARROWS +
      (a > 0 ? dot(ncX(PB208[1]), ncY(PB208[0]), R, a) : '') +
      (b > 0 ? dot(ncX(PO216[1]), ncY(PO216[0]), R, b) : '')
    );
  }
  const k = Math.floor(ms / STEP),
    f = Math.max(0, ms - k * STEP - STAY) / MOVE,
    e = f * f * (3 - 2 * f);
  if (k < 2) {
    const a = [PO216, PB212][k],
      [x, y] = at(a, [PB212, BI212][k], e);
    return NC_CELLS + (f === 0 ? frame(a) : '') + NC_ARROWS + dot(x, y, R);
  }
  /* 分かれたあとの 2 粒。中心が 1 より近い間（分かれた直後と合流の直前）は 1 粒にまとめる */
  const [from1, from2] = k === 2 ? [BI212, BI212] : [PO212, TL208],
    [to1, to2] = k === 2 ? [PO212, TL208] : [PB208, PB208],
    [x1, y1] = at(from1, to1, e),
    [x2, y2] = at(from2, to2, e),
    frames = f === 0 ? (k === 2 ? frame(BI212) : frame(PO212) + frame(TL208)) : '';
  const dots = Math.hypot(x1 - x2, y1 - y2) < 1 ? dot(x1, y1, R) : dot(x2, y2, R_A) + dot(x1, y1, R_BM);
  return NC_CELLS + frames + NC_ARROWS + dots;
}
