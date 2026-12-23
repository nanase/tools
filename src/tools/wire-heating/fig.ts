/** 配線の発熱のページの図: 線の断面のまわりの空気 */

import { random } from '@lib/num/rng';
import { COL, colorbar, fmtC, font, heat, label, sizeCv } from './paint';
import { type Particle, paintField, particles } from './particles';
import { linePlume, type Outline } from './plume';
import type { WireSim } from './sim';
import type { Ctx, WireOpt } from './types';

/** 被覆を含めた線の外形（丸線は半径、角線は幅と高さ） */
export const outerOf = (s: WireSim): Outline =>
  s.g.shape === 'round' ? s.g.d / 2 + s.g.ins : { w: s.g.w + 2 * s.g.ins, h: s.g.t + 2 * s.g.ins };
export function drawAir(cv: HTMLCanvasElement, s: WireSim, c: Ctx, o: WireOpt, parts: Particle[]): void {
  const { g, w, h } = sizeCv(cv),
    T = c.T;
  let im = 0;
  for (let i = 1; i < T.length; i++) if (T[i] > T[im]) im = i;
  const out = outerOf(s),
    pl = linePlume(s.L.qc(T[im]), s.L.ts(T[im]) - c.Ta, c.Ta, o.wind, out),
    top = c.Ta + Math.max(5, pl.at(0, 0.004)[0]);
  const W = 0.04,
    yLo = -0.008,
    yHi = 0.05,
    narrow = w < 520,
    sc = Math.min((w - (narrow ? 60 : 190)) / W, (h - 20) / (yHi - yLo)),
    bw = W * sc,
    bh = (yHi - yLo) * sc,
    bx = narrow ? 8 : Math.max(8, (w - 160 - bw) / 2),
    by = (h - bh) / 2;
  const toPx = (x: number, y: number): [number, number] => [bx + (x + W / 2) * sc, by + (yHi - y) * sc];
  paintField(
    g,
    { x: bx, y: by, w: bw, h: bh },
    120,
    150,
    (j) => {
      const row = pl.row(yHi - ((j + 0.5) / 150) * (yHi - yLo));
      return (i) => row(-W / 2 + ((i + 0.5) / 120) * W);
    },
    top - c.Ta,
  );
  g.strokeStyle = COL.grid2;
  g.lineWidth = 1;
  g.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
  /* 周りから吸い込まれて昇る粒 */
  const vel = (x: number, y: number): [number, number] => {
    const [, u, v] = pl.at(x, y),
      uc0 = pl.at(0, Math.max(y, 0.002))[1];
    return [v - Math.sign(x) * 0.18 * uc0 * Math.exp(-Math.abs(x) / 0.012), u + 0.004];
  };
  particles(
    g,
    parts,
    90,
    () =>
      random() < 0.5
        ? { x: (random() - 0.5) * 0.006, y: (random() - 0.3) * 0.004 }
        : { x: (random() - 0.5) * W, y: yLo + random() * 0.02 },
    vel,
    toPx,
    (p) => p.y < yHi && Math.abs(p.x) < W / 2,
    c.dt,
  );
  /* 線の断面。丸線は円、角線は長方形（小さすぎるときは見える大きさまで広げる）。被覆は灰の縁 */
  const [cx, cy] = toPx(0, 0),
    gm = s.g,
    ins = gm.ins * sc;
  let rp: number;
  g.fillStyle = heat(1);
  g.strokeStyle = COL.ink;
  g.lineWidth = 1;
  if (gm.shape === 'round') {
    rp = Math.max(2.5, (gm.d / 2) * sc);
    if (ins > 0) {
      g.fillStyle = COL.ink3;
      g.beginPath();
      g.arc(cx, cy, rp + Math.max(1.5, ins), 0, Math.PI * 2);
      g.fill();
      g.fillStyle = heat(1);
    }
    g.beginPath();
    g.arc(cx, cy, rp, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = COL.screen;
    g.lineWidth = 2;
    g.stroke();
  } else {
    const ww = Math.max(3, gm.w * sc),
      hh = Math.max(2, gm.t * sc);
    if (ins > 0) {
      const e = Math.max(1.5, ins);
      g.fillStyle = COL.ink3;
      g.fillRect(cx - ww / 2 - e, cy - hh / 2 - e, ww + 2 * e, hh + 2 * e);
      g.fillStyle = heat(1);
    }
    /* 周りの空気と同じ淡い色になるので、地の色で縁取って形を見せる */
    g.strokeStyle = COL.screen;
    g.lineWidth = 2;
    g.strokeRect(cx - ww / 2 - 1, cy - hh / 2 - 1, ww + 2, hh + 2);
    g.fillRect(cx - ww / 2, cy - hh / 2, ww, hh);
    rp = ww / 2;
  }
  /* 高さごとの値 */
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  for (const yy of [0.01, 0.03]) {
    const [, py] = toPx(0, yy),
      [d, u] = pl.at(0, yy),
      tx = narrow ? bx + bw * 0.55 : bx + bw + 12;
    if (!narrow) {
      g.strokeStyle = COL.sink;
      g.setLineDash([2, 3]);
      g.beginPath();
      g.moveTo(cx, py);
      g.lineTo(tx - 4, py);
      g.stroke();
      g.setLineDash([]);
    }
    font(g, 15, 700, true);
    g.fillStyle = COL.ink;
    label(g, fmtC(c.Ta + d), tx, py - 9);
    font(g, 13, 500, true);
    g.fillStyle = COL.sink;
    label(g, `${Math.round(yy * 100)} cm 上・${Number(u.toPrecision(2))} m/s`, tx, py + 9);
  }
  font(g, 13, 500, true);
  g.fillStyle = COL.sink;
  g.textBaseline = 'top';
  g.fillText('幅 4 cm', bx + 4, by + 4);
  font(g, 15, 700, true);
  g.fillStyle = COL.ink;
  g.textBaseline = 'middle';
  label(g, `線 ${fmtC(T[im])}`, cx + rp + 8, cy);
  colorbar(g, w - 18, 16, h - 32, c.Ta, top);
}
