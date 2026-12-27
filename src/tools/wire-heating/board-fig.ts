/** 配線の発熱のページの図: 基板の電流密度の値と、配線に沿った温度のグラフ */

import { BD } from './board';
import { axes, limits } from './graph';
import { COL, sizeCv } from './paint';
import type { BoardRec, Ctx } from './types';

/** セル k の電流密度 [A/m²] */
export function jAt(b: BoardRec, k: number, I: number): number {
  const { NX } = BD,
    i = k % NX,
    V = b.V,
    s = I * b.R[b.R.length - 1];
  /** 最後まで残っている銅箔のセル（V は最後の電位なので、それに合わせる） */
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
/** 配線に沿った温度。パッドの間の銅箔のセルを電位の順に 60 に分け、それぞれの最高を結ぶ */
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
