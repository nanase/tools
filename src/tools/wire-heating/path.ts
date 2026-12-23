/**
 * 経路の図（斜め上から見た立体）。机に立てた耐熱の板に、碍子で線を張る。
 * 線と空気の面は正面を向けて温度の色をそのまま塗るので、点の位置は板の上の座標と同じになる。
 * 碍子はいつも点と一緒に動く。電線は、左にある端子から左へ、右にある端子から右へ引く
 */

import { random } from '@lib/num/rng';
import { fillPoly, MATS, type P2, ring, rod, SC, sceneBar, shade, slab, stamp, still, tag } from './bench';
import { fmtC, font, type G, heat, lenText, sizeCv } from './paint';
import { PATH_H } from './params';
import { type Particle, paintField, particles } from './particles';
import { airField, airGrid, type Src } from './plume';
import { pathPlumes, type WireSim } from './sim';
import type { Ctx } from './types';
import { type Path, pathOf } from './wire';

export const pathBox = (w: number, h: number): { x0: number; y0: number; s: number } => {
  const s = Math.min(w - 40, (h - 28) / PATH_H);
  return { x0: Math.max(8, (w - 30 - s) / 2), y0: Math.max(10, (h - 28 - PATH_H * s) * 0.6), s };
};
/** 経路の空気の場。同じ時刻・同じ記録の間は使い回す */
let air: { s: WireSim | null; key: string; grid: Float32Array; pl: Src[] } = {
  s: null,
  key: '',
  grid: new Float32Array(0),
  pl: [],
};
const back = still();
/** 線の形。計算の 120 区間を 4 つずつに細かく分け、碍子の所まで曲がるように描く */
const FINE = 4;
let fine: { key: string; pts: [number, number][] } = { key: '', pts: [] };
function fineOf(ctrl: [number, number][], n: number): [number, number][] {
  const key = `${n}:${ctrl.join(';')}`;
  if (fine.key !== key) fine = { key, pts: pathOf(ctrl, n * FINE).pts };
  return fine.pts;
}
const PANEL = '#1f2529';
const D = 9;

function drawBack(g: G, w: number, h: number, B: { x0: number; y0: number; s: number }): void {
  const bh = PATH_H * B.s,
    y1 = B.y0 + bh,
    hz = Math.min(h - 22, y1 - Math.min(40, bh * 0.16));
  g.fillStyle = MATS.wall[0];
  g.fillRect(0, 0, w, h);
  g.fillStyle = MATS.wood[1];
  g.fillRect(0, hz, w, h - hz);
  g.strokeStyle = shade(MATS.wood[1], -0.16);
  g.lineWidth = 1;
  g.beginPath();
  for (let y = hz + 9, d = 9; y < h; d *= 1.35, y += d) {
    g.moveTo(0, y);
    g.lineTo(w, y);
  }
  g.stroke();
  /* 板の影と、足 */
  fillPoly(
    g,
    [
      [B.x0 + 6, y1 + 2],
      [B.x0 + B.s + 4, y1 + 2],
      [B.x0 + B.s + 44, hz + 4],
      [B.x0 + B.s, hz + 4],
    ],
    '#2f241b',
  );
  g.fillStyle = PANEL;
  g.fillRect(B.x0, B.y0, B.s, bh);
  fillPoly(
    g,
    [
      [B.x0, B.y0],
      [B.x0 + D, B.y0 - D * 0.8],
      [B.x0 + B.s + D, B.y0 - D * 0.8],
      [B.x0 + B.s, B.y0],
    ],
    '#4a555c',
  );
  fillPoly(
    g,
    [
      [B.x0 + B.s, B.y0],
      [B.x0 + B.s + D, B.y0 - D * 0.8],
      [B.x0 + B.s + D, y1 - D * 0.8],
      [B.x0 + B.s, y1],
    ],
    '#12171a',
  );
  /* 図の幅の 1/10 ごとの方眼 */
  g.strokeStyle = shade(PANEL, 0.07);
  g.beginPath();
  for (let k = 1; k < 10; k++) {
    const x = Math.round(B.x0 + (k / 10) * B.s) + 0.5;
    g.moveTo(x, B.y0);
    g.lineTo(x, y1);
  }
  for (let v = 0.1; v < PATH_H; v += 0.1) {
    const y = Math.round(B.y0 + v * B.s) + 0.5;
    g.moveTo(B.x0, y);
    g.lineTo(B.x0 + B.s, y);
  }
  g.stroke();
  for (const u of [0.12, 0.88]) {
    const x = B.x0 + u * B.s;
    slab(g, 'metal', x - 15, y1 - 7, x + 15, Math.min(h - 3, y1 + 6), 6, 5);
  }
}
/** 碍子。線を掛ける白い陶器の頭。k は大きさの倍率 */
function knob(g: G, x: number, y: number, on: boolean, k: number): void {
  const disc = (dx: number, dy: number, r: number, c: string) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x + dx * k, y + dy * k, r * k, 0, Math.PI * 2);
    g.fill();
  };
  disc(0.6, 1, 7.4, SC.edge);
  disc(0, 0, 6.4, MATS.cera[2]);
  disc(-0.5, -0.6, 5.6, on ? '#ffffff' : MATS.cera[0]);
  disc(0, 0, 2.2, '#5d6266');
}

export function drawPath(
  cv: HTMLCanvasElement,
  s: WireSim | null,
  c: Ctx | null,
  o: { d: number; ends: 'sink' | 'free'; scale: number; air: boolean },
  ctrl: [number, number][],
  drag: { k: number; path: Path } | null,
  parts: Particle[],
): void {
  const { g, w, h } = sizeCv(cv),
    B = pathBox(w, h),
    P = (x: number, y: number): [number, number] => [B.x0 + x * B.s, B.y0 + y * B.s],
    sc = o.scale,
    lw = Math.max(5, Math.min(16, o.d * 12)),
    live = !drag && s && c && s.path;
  stamp(g, back, 'p', w, h, (k) => drawBack(k, w, h, B));
  if (live && o.air && s.path) {
    const key = `${c.i}:${sc}`,
      nx = 90,
      ny = 50;
    if (air.s !== s || air.key !== key) {
      const pl = pathPlumes(s.path, s.L, s.dx, c.Ta, c.T),
        grid = airGrid(pl, sc, PATH_H * sc, nx, ny);
      air = { s, key, grid, pl };
    }
    const A = air,
      pt = s.path;
    paintField(
      g,
      { x: B.x0, y: B.y0, w: B.s, h: PATH_H * B.s },
      nx,
      ny,
      (j) => (k) => A.grid[j * nx + k],
      c.top - c.Ta,
    );
    particles(
      g,
      parts,
      110,
      () => {
        const p = pt.pts[Math.floor(random() * pt.pts.length)];
        return { x: p[0] + (random() - 0.5) * 0.002, y: -p[1] };
      },
      (x, y) => [0, Math.max(0.01, airField(A.pl, x, -y)[1])],
      (x, y) => P(x / sc, -y / sc),
      (p) => -p.y > 0 && p.x > 0 && p.x < sc,
      c.dt,
      SC.air,
    );
  }
  /* 電源の電線。左にある端子は左へ、右にある端子は右へ。横の位置がほぼ同じなら、どちらも近い側へ */
  const ends = [P(...ctrl[0]), P(...ctrl[ctrl.length - 1])];
  ends.forEach(([x, y], k) => {
    const left = Math.abs(ends[0][0] - ends[1][0]) < 60 ? x < w / 2 : k === 0 ? x <= ends[1][0] : x < ends[0][0];
    rod(
      g,
      [
        [x, y],
        [left ? -6 : B.x0 + B.s + D + 60, y + 5],
      ],
      8,
      k ? 'black' : 'red',
      'butt',
    );
  });
  const pts: P2[] = drag
    ? drag.path.pts.map(([x, y]) => P(x, y))
    : s?.path
      ? s.path.pts.map(([x, y]) => P(x / sc, y / sc))
      : [];
  const cutI = !drag && s && c && s.cut !== null && s.tMelt !== null && c.pt >= s.tMelt ? s.cut : -1;
  /* 線の下の縁取り（空気の色と見分ける） */
  const n = pts.length,
    line = n ? fineOf(ctrl, n).map(([x, y]) => P(x, y)) : [],
    /** 区間 i と i + 1 の間は切れている */
    off = (k: number) => cutI >= 0 && k >= (cutI + 0.5) * FINE && k < (cutI + 1.5) * FINE;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = SC.edge;
  g.lineWidth = lw + 2.6;
  g.beginPath();
  line.forEach((p, k) => {
    if (k && !off(k)) g.lineTo(p[0], p[1]);
    else g.moveTo(p[0], p[1]);
  });
  g.stroke();
  g.lineWidth = lw;
  for (let i = 0; i < n; i++) {
    g.strokeStyle = live && c ? heat((c.T[i] - c.Ta) / (c.top - c.Ta)) : MATS.metal[0];
    g.beginPath();
    for (let k = i * FINE; k <= Math.min((i + 1) * FINE, line.length - 1); k++) {
      if (k > i * FINE && !off(k)) g.lineTo(line[k][0], line[k][1]);
      else g.moveTo(line[k][0], line[k][1]);
    }
    g.stroke();
  }
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
  /* 端子 */
  for (const [x, y] of ends) {
    slab(g, o.ends === 'sink' ? 'metal' : 'cera', x - 10, y - 10, x + 10, y + 10, 5, 4);
    g.fillStyle = MATS.brass[2];
    g.beginPath();
    g.arc(x, y, 6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = MATS.brass[0];
    g.beginPath();
    g.arc(x - 0.6, y - 0.6, 5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = MATS.brass[2];
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x - 3.4, y + 2.4);
    g.lineTo(x + 2.4, y - 3.4);
    g.stroke();
  }
  /* 隣の点と近い所（渦巻きの中ほど）では、線の温度の色が見えるように碍子を小さくする */
  const near = (k: number, d: number) => Math.hypot(ctrl[k][0] - ctrl[k + d][0], ctrl[k][1] - ctrl[k + d][1]) * B.s;
  ctrl.forEach((p, k) => {
    if (k && k < ctrl.length - 1)
      knob(g, ...P(...p), drag?.k === k, Math.max(0.3, Math.min(1, Math.min(near(k, -1), near(k, 1)) / 24)));
  });
  if (cutI >= 0) {
    const [ax, ay] = pts[cutI],
      [bx, by] = pts[cutI + 1];
    g.strokeStyle = SC.warn;
    g.lineWidth = 2;
    for (const [x, y] of [pts[cutI], pts[cutI + 1]]) {
      g.beginPath();
      g.arc(x, y, lw / 2 + 2, 0, Math.PI * 2);
      g.stroke();
    }
    font(g, 15, 700);
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    tag(g, '溶断', (ax + bx) / 2, Math.min(ay, by) - lw, SC.warn);
  }
  if (live && c && s) {
    let im = 0;
    for (let i = 1; i < c.T.length; i++) if (c.T[i] > c.T[im]) im = i;
    const [x, y] = pts[im];
    ring(g, x, y, lw / 2 + 4);
    font(g, 15, 700, true);
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    tag(g, fmtC(c.T[im]), x, y - lw / 2 - 8);
    font(g, 13, 500, true);
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    tag(g, `幅 ${lenText(sc)}・長さ ${lenText(s.len)}`, B.x0 + B.s / 2, h - 5, SC.sub);
    sceneBar(g, w, h, h - 50, c.Ta, c.top);
  }
}
/** 経路の図の画面座標 → 制御点の座標（図の幅を 1） */
export function pathCoord(cv: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
  const r = cv.getBoundingClientRect(),
    B = pathBox(r.width, r.height);
  return [(clientX - r.left - B.x0) / B.s, (clientY - r.top - B.y0) / B.s];
}
