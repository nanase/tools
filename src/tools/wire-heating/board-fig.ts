/** 配線の発熱のページの図: 基板の温度と電流密度、配線に沿った温度 */

import { parseRgb } from '@lib/gfx/color';
import { BD } from './board';
import { axes, limits } from './graph';
import { COL, colorbar, fmtC, font, type G, heatRGB, label, sizeCv } from './paint';
import type { BoardRec, Ctx } from './types';

const boardCv = typeof document === 'undefined' ? null : document.createElement('canvas');
let boardGeom = { x0: 0, y0: 0, s: 1 };
/** 升 k の電流密度 [A/m²] */
function jAt(b: BoardRec, k: number, I: number): number {
  const { NX } = BD,
    i = k % NX,
    V = b.V,
    s = I * b.R[b.R.length - 1];
  /** 最後まで残っている銅箔の升（V は最後の電位なので、それに合わせる） */
  const ok = (kk: number) => kk >= 0 && kk < b.cu.length && !!b.cu[kk] && !Number.isFinite(b.cutAt[kk]);
  const side = (d: number, on: boolean): [number, number] => (on ? [1, d] : [0, 0]);
  const [nl, l] = side(V[k - 1] - V[k], i > 0 && ok(k - 1)),
    [nr, r] = side(V[k] - V[k + 1], i < NX - 1 && ok(k + 1)),
    [nu, u] = side(V[k - NX] - V[k], ok(k - NX)),
    [nd, dn] = side(V[k] - V[k + NX], ok(k + NX));
  const gx = (l + r) / Math.max(1, nl + nr),
    gy = (u + dn) / Math.max(1, nu + nd);
  return ((Math.hypot(gx, gy) * s) / BD.dx) * (b.sq[k] / b.tEff);
}
export function jMax(b: BoardRec, I: number): number {
  let m = 0;
  for (const k of b.idx) if (!Number.isFinite(b.cutAt[k])) m = Math.max(m, jAt(b, k, I));
  return m;
}
export function drawBoard(
  cv: HTMLCanvasElement,
  b: BoardRec,
  c: Ctx,
  I: number,
  view: 'T' | 'J',
  hover: [number, number] | null,
): void {
  const { g, w, h } = sizeCv(cv),
    { NX, NY } = BD,
    s = Math.min((w - 48) / NX, (h - 16) / NY),
    x0 = 8,
    y0 = (h - NY * s) / 2,
    T = c.T;
  boardGeom = { x0, y0, s };
  if (!boardCv) return;
  boardCv.width = NX;
  boardCv.height = NY;
  const ig = boardCv.getContext('2d') as G,
    img = ig.createImageData(NX, NY),
    span = c.top - c.Ta,
    bg = parseRgb(COL.screen),
    jc = parseRgb(COL.ch2),
    jm = view === 'J' && I > 0 ? jMax(b, I) : 1,
    /** 時刻 pt に残っている銅箔 */
    live = (k: number) => !!b.cu[k] && b.cutAt[k] > c.pt;
  for (let k = 0; k < NX * NY; k++) {
    let col: number[];
    if (view === 'T') col = heatRGB((T[k] - c.Ta) / span);
    else if (live(k) && I > 0) {
      const u = 0.15 + 0.85 * Math.min(1, jAt(b, k, I) / jm);
      col = bg.map((v, i) => Math.round(v + (jc[i] - v) * u));
    } else if (live(k)) col = bg.map((v, i) => Math.round(v + (jc[i] - v) * 0.15));
    else col = bg;
    img.data[k * 4] = col[0];
    img.data[k * 4 + 1] = col[1];
    img.data[k * 4 + 2] = col[2];
    img.data[k * 4 + 3] = 255;
  }
  ig.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = view === 'T';
  g.drawImage(boardCv, x0, y0, NX * s, NY * s);
  /* 銅箔の縁 */
  g.strokeStyle = view === 'T' ? 'rgba(255,255,255,.55)' : COL.sink;
  g.lineWidth = 1;
  g.beginPath();
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!live(k)) continue;
      const X = x0 + i * s,
        Y = y0 + j * s;
      if (i === 0 || !live(k - 1)) {
        g.moveTo(X, Y);
        g.lineTo(X, Y + s);
      }
      if (i === NX - 1 || !live(k + 1)) {
        g.moveTo(X + s, Y);
        g.lineTo(X + s, Y + s);
      }
      if (j === 0 || !live(k - NX)) {
        g.moveTo(X, Y);
        g.lineTo(X + s, Y);
      }
      if (j === NY - 1 || !live(k + NX)) {
        g.moveTo(X, Y + s);
        g.lineTo(X + s, Y + s);
      }
    }
  g.stroke();
  g.strokeStyle = COL.grid2;
  g.strokeRect(x0 + 0.5, y0 + 0.5, NX * s - 1, NY * s - 1);
  /* 溶けた升（赤の枠）と「溶断」の札 */
  let mx0 = -1,
    my0 = -1;
  g.strokeStyle = COL.warn;
  g.lineWidth = 1.5;
  for (const k of b.idx)
    if (b.cutAt[k] <= c.pt) {
      const X = x0 + (k % NX) * s,
        Y = y0 + ((k / NX) | 0) * s;
      g.strokeRect(X + 0.75, Y + 0.75, s - 1.5, s - 1.5);
      mx0 = X + s / 2;
      my0 = Y + s;
    }
  if (mx0 >= 0) {
    font(g, 15, 700);
    g.fillStyle = COL.warn;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    label(g, '溶断', mx0, my0 + 8);
  }
  /* 最高の位置 */
  let km = b.idx[0];
  for (const k of b.idx) if (T[k] > T[km]) km = k;
  if (view === 'T') {
    const mx = x0 + ((km % NX) + 0.5) * s,
      my = y0 + (((km / NX) | 0) + 0.5) * s;
    g.strokeStyle = COL.ink;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(mx, my, 7, 0, Math.PI * 2);
    g.stroke();
    font(g, 15, 700, true);
    g.fillStyle = COL.ink;
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    label(g, fmtC(T[km]), Math.min(x0 + NX * s - 30, Math.max(x0 + 30, mx)), my - 10);
  }
  if (hover) {
    const [i, j] = hover;
    if (i >= 0 && i < NX && j >= 0 && j < NY) {
      const k = j * NX + i;
      font(g, 13, 500, true);
      g.fillStyle = COL.ink;
      g.textAlign = 'left';
      g.textBaseline = 'top';
      label(
        g,
        view === 'T' ? fmtC(T[k]) : b.cu[k] ? `${Number((jAt(b, k, I) * 1e-6).toPrecision(3))} A/mm²` : '基材',
        x0 + 6,
        y0 + 6,
      );
    }
  }
  font(g, 13, 500, true);
  g.fillStyle = COL.ink;
  g.textAlign = 'left';
  g.textBaseline = 'bottom';
  label(g, '30 × 18 mm', x0 + 6, y0 + NY * s - 4);
  if (view === 'T') colorbar(g, w - 18, 16, h - 32, c.Ta, c.top);
}
/** 基板の図の画面座標 → 升の番号 [i, j] */
export function boardCell(cv: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const r = cv.getBoundingClientRect();
  return [
    Math.floor((clientX - r.left - boardGeom.x0) / boardGeom.s),
    Math.floor((clientY - r.top - boardGeom.y0) / boardGeom.s),
  ];
}
/** 配線に沿った温度。パッドの間の銅箔の升を電位の順に 60 に分け、それぞれの最高を結ぶ */
export function drawBprof(cv: HTMLCanvasElement, b: BoardRec, c: Ctx): void {
  const { g, w, h } = sizeCv(cv),
    nb = 60,
    cnt = new Float64Array(nb),
    mx = new Float64Array(nb).fill(Number.NEGATIVE_INFINITY);
  for (const k of b.idx) {
    const u = Math.max(0, Math.min(nb - 1, Math.floor((1 - b.V[k]) * nb)));
    cnt[u]++;
    mx[u] = Math.max(mx[u], c.T[k]);
  }
  const box = { x: 44, y: 10, w: w - 56, h: h - 48 };
  const { X, Y } = axes(
    g,
    box,
    0,
    100,
    c.Ta,
    c.top + (c.top - c.Ta) * 0.08,
    (v) => (v === 0 ? '左' : v === 100 ? '右' : ''),
    '左のパッド → 右のパッド',
    '°C',
  );
  limits(g, box, Y, c);
  g.strokeStyle = COL.ch1;
  g.lineWidth = 2.2;
  g.beginPath();
  let first = true;
  for (let u = 0; u < nb; u++)
    if (cnt[u]) {
      const x = X(((u + 0.5) / nb) * 100),
        y = Y(mx[u]);
      if (first) g.moveTo(x, y);
      else g.lineTo(x, y);
      first = false;
    }
  g.stroke();
}
