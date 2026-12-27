/**
 * 基板の図（斜め上から見た立体）。上の面は温度か電流密度の色をそのまま塗り、
 * 基板の厚み・銅箔の厚み・はんだ・電線を周りに足す。銅箔と基板の厚みは入力の厚さに合わせて変わる
 */

import { parseRgb } from '@lib/gfx/color';
import { fillPoly, MATS, type P2, ring, rod, SC, sceneBar, shade, stamp, still, tag } from './bench';
import { BD } from './board';
import { jAt, jMax } from './board-fig';
import { fmtC, font, type G, heatTo, sizeCv } from './paint';
import type { BoardRec, Ctx } from './types';

const MM = BD.dx * 1e3,
  BW = BD.NX * MM,
  BH = BD.NY * MM;
/** 見る向き。横へ 6°、見下ろす角度 52° */
const YAW = (6 * Math.PI) / 180,
  PITCH = (52 * Math.PI) / 180,
  C = Math.cos(YAW),
  K = Math.sin(YAW),
  SP = Math.sin(PITCH),
  CP = Math.cos(PITCH);
/** 基板の下の足の高さ [mm] */
const LIFT = 2.8;

interface View {
  s: number;
  /** 基板の上の (x 右, y 手前, z 上) [mm] → 画面 */
  P: (x: number, y: number, z?: number) => P2;
  /** 基板の面から up [px] だけ持ち上げた面に絵を描く変換（単位は mm） */
  on: (g: G, up: number) => void;
  /** その面の上の点の画面座標 → 基板の上の (x, y) [mm] */
  inv: (px: number, py: number, up: number) => P2;
}
function viewOf(w: number, h: number, tb: number): View {
  const mob = w < 520,
    padR = mob ? 30 : 66,
    sideX = 2.6,
    /* 横は基板と電線、縦は基板と厚み */
    wide = BW * C + BH * K + 2 * sideX,
    tall = (BH * C + BW * K) * SP + (tb + 3.4) * CP,
    s = Math.min((w - padR) / wide, (h - (mob ? 44 : 20)) / tall),
    ox = (w - padR - (BW * C + BH * K) * s) / 2 + (mob ? 3 : 0),
    oy = (h - tall * s) / 2 + BW * K * SP * s + (mob ? 2 : 0);
  return {
    s,
    P: (x, y, z = 0) => [ox + (x * C + y * K) * s, oy + (y * C - x * K) * SP * s - z * CP * s],
    on: (g, up) => g.transform(C * s, -K * SP * s, K * s, C * SP * s, ox, oy - up),
    inv: (px, py, up) => {
      const a = (px - ox) / s,
        q = (py - oy + up) / s / SP;
      return [a * C - q * K, a * K + q * C];
    },
  };
}

const mapCv = typeof document === 'undefined' ? null : document.createElement('canvas');
const back = still();
/** 銅箔の輪郭。溶けたセルが増えたときだけ作り直す */
let foil: { b: BoardRec | null; n: number; body: Path2D; edge: Path2D } | null = null;
function foilOf(b: BoardRec, pt: number) {
  let n = 0;
  for (const k of b.idx) if (b.cutAt[k] <= pt) n++;
  if (foil && foil.b === b && foil.n === n) return foil;
  const { NX, NY } = BD,
    live = (i: number, j: number) =>
      i >= 0 && j >= 0 && i < NX && j < NY && !!b.cu[j * NX + i] && b.cutAt[j * NX + i] > pt;
  let body = '',
    edge = '';
  for (let j = 0; j < NY; j++) {
    /* 横につながるセルを 1 つの四角にまとめる */
    for (let i = 0; i < NX; i++) {
      if (!live(i, j)) continue;
      const i0 = i;
      while (live(i + 1, j)) i++;
      body += `M${i0 * MM} ${j * MM}H${(i + 1) * MM}v${MM * 1.02}H${i0 * MM}z`;
    }
  }
  const run = (
    n1: number,
    n2: number,
    on: (a: number, c: number) => boolean,
    add: (a: number, c0: number, c1: number) => void,
  ) => {
    for (let a = 0; a <= n1; a++)
      for (let c = 0; c < n2; c++) {
        if (!on(a, c)) continue;
        const c0 = c;
        while (c + 1 < n2 && on(a, c + 1)) c++;
        add(a, c0, c + 1);
      }
  };
  run(
    NY,
    NX,
    (j, i) => live(i, j) !== live(i, j - 1),
    (j, a, c) => {
      edge += `M${a * MM} ${j * MM}H${c * MM}`;
    },
  );
  run(
    NX,
    NY,
    (i, j) => live(i, j) !== live(i - 1, j),
    (i, a, c) => {
      edge += `M${i * MM} ${a * MM}V${c * MM}`;
    },
  );
  foil = { b, n, body: new Path2D(body), edge: new Path2D(edge) };
  return foil;
}
/** パッドの縦の中央 [mm]（左、右） */
function pads(b: BoardRec): [number, number] {
  const at = (i: number) => {
    let a = -1,
      z = -1;
    for (let j = 0; j < BD.NY; j++)
      if (b.cu[j * BD.NX + i]) {
        if (a < 0) a = j;
        z = j;
      }
    return ((a + z + 1) / 2) * MM;
  };
  return [at(3), at(BD.NX - 4)];
}

/** 机のマットと、基板の影・足 */
function drawBack(g: G, w: number, h: number, V: View, tb: number): void {
  g.fillStyle = MATS.mat[0];
  g.fillRect(0, 0, w, h);
  /* 5 mm の方眼 */
  g.strokeStyle = shade(MATS.mat[0], 0.09);
  g.lineWidth = 1;
  g.beginPath();
  const z = -tb - LIFT;
  for (let x = -40; x <= 70; x += 5) {
    g.moveTo(...V.P(x, -40, z));
    g.lineTo(...V.P(x, 60, z));
  }
  for (let y = -40; y <= 60; y += 5) {
    g.moveTo(...V.P(-40, y, z));
    g.lineTo(...V.P(70, y, z));
  }
  g.stroke();
  /* 影（光は左の奥の上から） */
  const o = (tb + LIFT) * 0.28;
  fillPoly(
    g,
    [V.P(o, o * 0.6, z), V.P(BW + o, o * 0.6, z), V.P(BW + o, BH + o * 0.6, z), V.P(o, BH + o * 0.6, z)],
    '#151a1d',
  );
  /* 手前の 2 本の足 */
  for (const x of [2.2, BW - 2.2]) {
    const r = 1.1,
      [ax, ay] = V.P(x - r, BH - 1.4, -tb),
      [bx] = V.P(x + r, BH - 1.4, -tb),
      by = V.P(x, BH - 1.4, z)[1],
      ww = bx - ax,
      [t, f, d] = MATS.brass;
    for (const [u0, u1, c] of [
      [0, 1, d],
      [0.08, 0.7, f],
      [0.2, 0.42, t],
    ] as const) {
      g.fillStyle = c;
      g.fillRect(ax + ww * u0, ay - 2, ww * (u1 - u0), by - ay + 2);
    }
  }
  /* 基板の手前と左の切り口。ガラス布の層を薄い筋で見せる */
  const [, f, l] = MATS.fr4;
  fillPoly(g, [V.P(0, BH), V.P(BW, BH), V.P(BW, BH, -tb), V.P(0, BH, -tb)], f);
  fillPoly(g, [V.P(0, 0), V.P(0, BH), V.P(0, BH, -tb), V.P(0, 0, -tb)], l);
  g.strokeStyle = shade(f, -0.22);
  g.lineWidth = 1;
  const nL = Math.max(1, Math.min(5, Math.round(tb / 0.35)));
  g.beginPath();
  for (let k = 1; k < nL; k++) {
    g.moveTo(...V.P(0, BH, (-tb * k) / nL));
    g.lineTo(...V.P(BW, BH, (-tb * k) / nL));
  }
  g.stroke();
}
/** パッドにはんだ付けした電線。左が赤、右が黒 */
function drawLead(g: G, V: View, yc: number, right: boolean, zc: number): void {
  const e = right ? 1 : -1,
    x0 = right ? BW - 2.1 : 2.1,
    X = (d: number) => x0 + e * d,
    d = 1.25,
    s = V.s,
    z = zc + d * 0.42;
  /* はんだの山 */
  const blob = (r: number, up: number, col: string, dx = 0, dy = 0) => {
    const ps: P2[] = [];
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2,
        q = Math.sin(a) < 0 ? up : 0;
      const p = V.P(x0 - e * 0.35 + Math.cos(a) * r * 1.05, yc + Math.sin(a) * r, zc);
      ps.push([p[0] + dx * s, p[1] - q * -Math.sin(a) * s + dy * s]);
    }
    fillPoly(g, ps, col);
  };
  blob(1.15, 0.3, MATS.tin[2]);
  blob(0.94, 0.4, MATS.tin[1], -0.04, -0.06);
  /* むいた芯線と、被覆 */
  rod(g, [V.P(X(-0.7), yc, z - 0.35), V.P(X(2.9), yc, z)], d * 0.62 * s, 'tin');
  const ps: P2[] = [];
  for (let k = 0; k <= 10; k++) {
    const t = k / 10;
    ps.push(V.P(X(2.7 + t * 9), yc + t * t * 2.6, z - t * t * 2.4));
  }
  rod(g, ps, d * s, right ? 'black' : 'red', 'butt');
  /* 被覆の切り口 */
  const [cx, cy] = ps[0];
  g.fillStyle = MATS[right ? 'black' : 'red'][2];
  g.beginPath();
  g.ellipse(cx, cy, d * s * 0.2, d * s * 0.5, -YAW, 0, Math.PI * 2);
  g.fill();
  blob(0.5, 0.26, MATS.tin[0], -0.22, -0.2);
}

/** 銅箔の厚みの見た目の高さ [px]。35 µm で 2.3 px。実物の比では見えないので厚く描き、6 px までに抑える */
const liftOf = (tcu: number) => Math.min(6, 1.2 + tcu / 32);
/** 表示中の図（カーソルの位置のセルを求めるのに使う） */
let shown: { V: View; lift: number; live: (i: number, j: number) => boolean } | null = null;
/**
 * 基板の図の画面座標 → セルの番号 [i, j]。銅箔は厚みの分だけ手前に見えるので、銅箔の上の面から下へ 1 px ずつ探し、
 * どの高さにも銅箔がなければ基材の面で求める。側面を指しても、その銅箔のセルになる
 */
export function boardCell(cv: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  if (!shown) return [-1, -1];
  const { V, lift, live } = shown,
    r = cv.getBoundingClientRect(),
    at = (up: number): [number, number] => {
      const [x, y] = V.inv(clientX - r.left, clientY - r.top, up);
      return [Math.floor(x / MM), Math.floor(y / MM)];
    };
  for (let up = lift; up > 0; up--) {
    const c = at(up);
    if (live(...c)) return c;
  }
  return at(0);
}
export function drawBoard(
  cv: HTMLCanvasElement,
  b: BoardRec,
  c: Ctx,
  I: number,
  view: 'T' | 'J',
  hover: [number, number] | null,
  size: { tcu: number; tb: number },
): void {
  const { g, w, h } = sizeCv(cv),
    { NX, NY } = BD,
    V = viewOf(w, h, size.tb),
    T = c.T,
    lift = liftOf(size.tcu),
    zc = lift / (V.s * CP);
  shown = {
    V,
    lift,
    live: (i, j) => i >= 0 && j >= 0 && i < NX && j < NY && !!b.cu[j * NX + i] && b.cutAt[j * NX + i] > c.pt,
  };
  if (!mapCv) return;
  stamp(g, back, `b${size.tb}`, w, h, (q) => drawBack(q, w, h, V, size.tb));
  /* 上の面の色（1 セル 1 画素） */
  mapCv.width = NX;
  mapCv.height = NY;
  const ig = mapCv.getContext('2d') as G,
    img = ig.createImageData(NX, NY),
    span = c.top - c.Ta,
    base = parseRgb('#1d4a3a'),
    lo = parseRgb('#2a3d47'),
    hi = parseRgb(SC.air),
    jm = view === 'J' && I > 0 ? jMax(b, I) : 1,
    live = (k: number) => !!b.cu[k] && b.cutAt[k] > c.pt;
  for (let k = 0; k < NX * NY; k++) {
    const at = k * 4;
    if (view === 'T') heatTo(img.data, at, (T[k] - c.Ta) / span);
    else {
      const on = live(k),
        u = on && I > 0 ? Math.min(1, jAt(b, k, I) / jm) : 0;
      for (let i = 0; i < 3; i++) img.data[at + i] = on ? Math.round(lo[i] + (hi[i] - lo[i]) * u) : base[i];
    }
    img.data[at + 3] = 255;
  }
  ig.putImageData(img, 0, 0);
  const F = foilOf(b, c.pt),
    face = (up: number, clip: boolean) => {
      g.save();
      V.on(g, up);
      if (clip) g.clip(F.body);
      g.imageSmoothingEnabled = view === 'T';
      g.drawImage(mapCv, 0, 0, BW, BH);
      g.restore();
    };
  if (view === 'T') face(0, false);
  else fillPoly(g, [V.P(0, 0), V.P(BW, 0), V.P(BW, BH), V.P(0, BH)], '#1d4a3a');
  /* 銅箔の厚み（手前の縁に銅の色が見える） */
  for (let k = 0; k < lift; k += 1) {
    g.save();
    V.on(g, k);
    g.fillStyle = MATS.copper[k < 1 ? 2 : 1];
    g.fill(F.body);
    g.restore();
  }
  face(lift, true);
  g.save();
  V.on(g, lift);
  g.strokeStyle = 'rgba(255,240,220,.6)';
  g.lineWidth = 1 / V.s;
  g.stroke(F.edge);
  g.restore();
  /* はんだと電線 */
  const [yl, yr] = pads(b);
  drawLead(g, V, yl, false, zc);
  drawLead(g, V, yr, true, zc);
  /* 溶けたセル */
  let my = Number.NEGATIVE_INFINITY,
    mx = 0;
  g.save();
  V.on(g, 0);
  g.strokeStyle = SC.warn;
  g.lineWidth = 1.5 / V.s;
  g.beginPath();
  for (const k of b.idx)
    if (b.cutAt[k] <= c.pt) {
      const i = k % NX,
        j = (k / NX) | 0;
      g.rect((i + 0.1) * MM, (j + 0.1) * MM, 0.8 * MM, 0.8 * MM);
      const p = V.P((i + 0.5) * MM, (j + 1) * MM);
      if (p[1] > my) [mx, my] = p;
    }
  g.stroke();
  g.restore();
  if (my > 0) {
    font(g, 15, 700);
    g.textAlign = 'center';
    g.textBaseline = 'top';
    tag(g, '溶断', mx, my + 8, SC.warn);
  }
  /* 最高の点 */
  if (view === 'T') {
    let km = b.idx[0];
    for (const k of b.idx) if (T[k] > T[km]) km = k;
    const [X, Y] = V.P(((km % NX) + 0.5) * MM, (((km / NX) | 0) + 0.5) * MM, zc);
    ring(g, X, Y, 6.5);
    font(g, 15, 700, true);
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    tag(g, fmtC(T[km]), X, Y - 11);
  }
  if (hover) {
    const [i, j] = hover;
    if (i >= 0 && i < NX && j >= 0 && j < NY) {
      const k = j * NX + i;
      font(g, 13, 500, true);
      g.textAlign = 'left';
      g.textBaseline = 'top';
      tag(
        g,
        view === 'T' ? fmtC(T[k]) : b.cu[k] ? `${Number((jAt(b, k, I) * 1e-6).toPrecision(3))} A/mm²` : '基材',
        10,
        10,
      );
    }
  }
  font(g, 13, 500, true);
  g.textAlign = 'left';
  g.textBaseline = 'bottom';
  tag(g, '30 × 18 mm', 10, h - 8, SC.sub);
  if (view === 'T') sceneBar(g, w, h, h - 32, c.Ta, c.top);
}
