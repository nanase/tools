/**
 * 基板の図の寸法と視点（DOM に依存しない）。長さは外径の半分を 1 とし、シェーダへそのまま渡す。
 * どの層の配線も、1 層目のうずまきを鏡映の行列で移した形と、ビアへつなぐ短い線で表す
 */
import { type Shape, spiral } from './coil';
import type { Conn, Stack } from './layers';
import { sig } from './params';
import { symAxis, thickScale } from './plot';

type P2 = readonly [number, number];

export interface BoardIn {
  sh: Shape;
  n: number;
  /** 画面の値 [mm] */
  dout: number;
  w: number;
  s: number;
  st: Stack;
  conn: Conn;
}

export interface Board {
  k: number;
  n: number;
  nl: number;
  par: boolean;
  /** 外側の中心線・巻線の間隔・配線の幅の半分・1 層の長さ */
  a0: number;
  p: number;
  hw: number;
  len: number;
  /** 層ごとの鏡映の行列（列の順）と、電流の向き（±1）・道のりの始まり */
  mat: number[];
  flow: number[];
  /** ビアへつなぐ線（層ごとに 2 本。端点 2 つと道のりの始まり） */
  link: number[];
  linkS: number[];
  /** ビア: x・y・上の層・下の層 */
  via: number[][];
  /** 端子 A・B: x・y・層 */
  term: number[][];
  viaR: number;
  termR: number;
  /** 丸の半径の上限（隣の巻線に触れない大きさ） */
  padMax: number;
  /** 配線の載る面の高さ、その下の誘電体の厚さ（最後の層は下に誘電体がない。1 層は基板の厚さ） */
  z: number[];
  th: number[];
  /** 持ち上げたレジストの膜の高さと、いちばん下の面 */
  film: number;
  bottom: number;
  /** 銅箔の厚さ（見えるように厚くする） */
  hc: number;
  /** 基板の辺の半分 */
  half: number;
  /** ビアと端子が並ぶ向き [rad] */
  viaA: number;
}

/** うずまきの長さ（端から端まで） */
function lengthOf(pts: readonly P2[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}

/** 層の間に空けるすき間。層が多いほど詰める */
const LIFT: Record<number, number> = { 2: 0.46, 4: 0.35, 6: 0.26 };

export function board({ sh, n, dout, w, s, st, conn }: BoardIn): Board {
  const R = dout / 2,
    nl = st.n,
    hw = w / 2 / R,
    p = (w + s) / R,
    a0 = 1 - hw,
    pts = spiral(sh.k, n, a0, p),
    len = lengthOf(pts),
    par = conn === 'par' || nl <= 1,
    /* 丸が隣の巻線に触れると短絡して見えるので、間隔の 4 割は必ず空ける */
    padMax = hw + (s / R) * 0.6,
    viaR = Math.min(padMax, Math.max(hw * 1.15, Math.min(p * 0.62, 0.034))),
    termR = Math.min(padMax, Math.max(hw * 1.5, 0.05));
  let M = [1, 0, 0, 1];
  const mat = [...M],
    flow = [1, 0],
    via: number[][] = [],
    ends: P2[][] = Array.from({ length: nl }, () => []);
  const out = pts[0],
    inn = pts[pts.length - 1],
    mul = (q: P2): P2 => [M[0] * q[0] + M[2] * q[1], M[1] * q[0] + M[3] * q[1]];
  const link: number[] = new Array(nl * 8).fill(9e3),
    linkS: number[] = new Array(nl * 2).fill(0);
  let run = len;
  for (let i = 1; i < nl; i++) {
    if (par) {
      mat.push(...M);
      flow.push(1, 0);
      continue;
    }
    /* layerPaths と同じ形: つなぎ目に近い対称軸で鏡映し、ビアは軸の上に置く */
    const inner = i % 2 === 1,
      j = mul(inner ? inn : out),
      th = symAxis(sh.k, j),
      c = Math.cos(2 * th),
      q = Math.sin(2 * th),
      [m0, m1, m2, m3] = M;
    M = [c * m0 + q * m1, q * m0 - c * m1, c * m2 + q * m3, q * m2 - c * m3];
    const j2 = mul(inner ? inn : out),
      mx = (j[0] + j2[0]) / 2,
      my = (j[1] + j2[1]) / 2,
      sg = Math.cos(th) * mx + Math.sin(th) * my < 0 ? -1 : 1,
      /* 外側のビアは、端子 A・B と重ならない所へ左右交互に離す */
      side = inner ? 0 : (i % 4 === 2 ? 1 : -1) * (termR + viaR + 0.035),
      d = (inner ? -p * 0.7 * Math.ceil(i / 2) : hw + 0.05) * sg,
      v: P2 = [mx + Math.cos(th) * d - Math.sin(th) * side, my + Math.sin(th) * d + Math.cos(th) * side];
    const l1 = Math.hypot(v[0] - j[0], v[1] - j[1]),
      l2 = Math.hypot(v[0] - j2[0], v[1] - j2[1]);
    link.splice((i - 1) * 8 + 4, 4, j[0], j[1], v[0], v[1]);
    linkS[(i - 1) * 2 + 1] = run;
    run += l1;
    link.splice(i * 8, 4, v[0], v[1], j2[0], j2[1]);
    linkS[i * 2] = run;
    run += l2;
    mat.push(...M);
    /* 内側へ流れる層は道のりが増え、外側へ流れる層は逆にたどる */
    flow.push(inner ? -1 : 1, inner ? run + len : run);
    run += len;
    via.push([v[0], v[1], i - 1, i]);
    ends[i].push(v);
  }
  if (par && nl > 1) for (const q of [out, inn]) via.push([q[0], q[1], 0, nl - 1]);
  const last = par ? inn : mul(nl % 2 ? inn : out),
    term = [
      [out[0], out[1], 0],
      [last[0], last[1], par ? 0 : nl - 1],
    ];
  /* 太い配線で外へ張り出したビアも、基板の内側に収める */
  const half = Math.max(
    (sh.k === 6 ? 1 / Math.cos(Math.PI / 6) : 1) + Math.max(2, dout * 0.08) / R,
    ...via.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) + viaR * 1.4),
  );
  /* 高さ。層と層の間を空けて持ち上げる */
  const ex = thickScale(dout) / R,
    z = [0],
    th = nl > 1 ? st.gaps.map((g) => g * ex) : [1.6 * ex];
  for (let i = 1; i < nl; i++) z.push(z[i - 1] - th[i - 1] - LIFT[nl]);
  if (nl > 1) th.push(0);
  return {
    k: sh.k,
    n,
    nl,
    par,
    a0,
    p,
    hw,
    len,
    mat,
    flow,
    link,
    linkS,
    via,
    term,
    viaR,
    termR,
    padMax,
    z,
    th,
    film: nl > 1 ? LIFT[nl] * 0.95 + 0.04 : 0.4,
    bottom: z[nl - 1] - th[nl - 1],
    hc: Math.min(0.03, Math.max(0.012, hw * 1.1)),
    half,
    viaA: Math.PI / 2 + (sh.k ? Math.PI / sh.k : 0),
  };
}

/* ---------- 視点 ---------- */
export interface Eye {
  /** 方位角・仰角 [rad]。方位角 0 は、ビアと端子が見やすい向き */
  az: number;
  el: number;
  zoom: number;
}
/** ビアの並ぶ向きを、画面のどの向き（右が 0、奥が 90°）の近くに置くか [°] */
const FRONT = -80;
/** 視点の方位角 0 に当たる、基板を回す角度 [rad]。基板の辺がいつも同じ斜めに見える 4 つの向きから、ビアが見やすいものを選ぶ */
export function az0(b: Board): number {
  const off = (q: number) => Math.abs((((((b.viaA * 180) / Math.PI + q - FRONT) % 360) + 540) % 360) - 180);
  return ([-150, -240, -330, -60].reduce((a, q) => (off(q) < off(a) ? q : a)) * Math.PI) / 180;
}
/** 初めの仰角 [rad] */
export const EL0 = 0.55;

export interface Cam {
  ca: number;
  sa: number;
  ce: number;
  se: number;
  /** 長さ 1 の大きさ（図の単位）と、回す中心の高さ */
  sc: number;
  mid: number;
}
/** 図の大きさ（400 × 280）。どの向きから見ても基板が収まる大きさを拡大率 1 とする */
export const VW = 400,
  VH = 280;
export function camera(b: Board, e: Eye): Cam {
  const az = e.az + az0(b),
    mid = (b.film + b.bottom) / 2,
    /* 真横では板の面も配線も線になって消えるので、わずかに傾ける */
    el = Math.abs(e.el) < 0.02 ? (e.el < 0 ? -0.02 : 0.02) : e.el;
  return {
    ca: Math.cos(az),
    sa: Math.sin(az),
    ce: Math.cos(el),
    se: Math.sin(el),
    sc: (134 / Math.hypot(b.half * Math.SQRT2, b.film - mid)) * e.zoom,
    mid,
  };
}
/** 図の上の位置（正射影） */
export function project(c: Cam, x: number, y: number, z: number): P2 {
  return [VW / 2 + (x * c.ca - y * c.sa) * c.sc, VH / 2 - ((x * c.sa + y * c.ca) * c.se + (z - c.mid) * c.ce) * c.sc];
}

/** 層 i の面にある点が、手前の板の陰に入って見えないか */
export function hidden(b: Board, c: Cam, x: number, y: number, z: number): boolean {
  const e = b.hc + 1e-3;
  return b.z.some((top, i) => {
    /* 板の厚さの真ん中の面まで、見る人の方へ進む */
    const dz = top - b.th[i] / 2 - z,
      q = (dz * c.ce) / c.se;
    return (c.se > 0 ? dz > e : dz < -e) && Math.max(Math.abs(x - q * c.sa), Math.abs(y - q * c.ca)) < b.half;
  });
}

/** 図に重ねる文字と記号: 層の名前・端子 A と B（陰に入ったら破線）・厚さの倍率 */
export function marks(b: Board, c: Cam, dout: number): string {
  const f = (x: number) => x.toFixed(1),
    B = b.half,
    names: [number, string][] = b.z.map((z, i) => [z, `L${i + 1}${i === 0 ? ' 表' : i === b.nl - 1 ? ' 裏' : ''}`]);
  if (b.nl === 1) names.push([b.bottom, '裏']);
  /* 名前は画面でいちばん左の角の横に、13 以上離して並べる。ずらしてもどの層か分かるように線で結ぶ */
  const left = [
    [-B, -B],
    [B, -B],
    [B, B],
    [-B, B],
  ].reduce((a, q) => (project(c, q[0], q[1], 0)[0] < project(c, a[0], a[1], 0)[0] ? q : a));
  let o = '',
    ly = -Infinity;
  for (const [[x, y], t] of names
    .map(([z, t]) => [project(c, left[0], left[1], z), t] as const)
    .sort((p, q) => p[0][1] - q[0][1])) {
    ly = Math.max(y + 4, ly + 13);
    o += `<path class="pcb-ld" d="M${f(x - 1)} ${f(y)}L${f(x - 9)} ${f(ly - 4)}"/><text x="${f(x - 12)}" y="${f(ly)}" text-anchor="end">${t}</text>`;
  }
  const at = b.term.map(([x, y, i]) => project(c, x, y, b.z[i] + b.hc));
  b.term.forEach(([x, y, i], k) => {
    const [X, Y] = at[k],
      [X2, Y2] = at[1 - k],
      /* もう片方の端子がすぐ上にあれば、名前を下に置く */
      low = Math.abs(X2 - X - 8) < 16 && Y2 < Y && Y - Y2 < 20,
      ring = `cx="${f(X)}" cy="${f(Y)}" r="${f(Math.max(3.4, b.termR * c.sc + 1.2))}"`;
    o += `<g class="pcb-tm${hidden(b, c, x, y, b.z[i]) ? ' pcb-bh' : ''}"><circle class="pcb-hl" ${ring}/><circle ${ring}/><text x="${f(X + 7)}" y="${f(low ? Y + 12 : Y - 5)}">${'AB'[k]}</text></g>`;
  });
  return `${o}<text class="ex" x="10" y="270">板の厚さ ×${sig(thickScale(dout), 2)}</text>`;
}
