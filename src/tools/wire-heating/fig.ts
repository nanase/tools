/** 配線の発熱のページの図: 線を横から見た図と、断面のまわりの空気 */

import { random } from '@lib/num/rng';
import { arrow, COL, colorbar, fmtC, font, heat, label, lenText, sizeCv } from './paint';
import { type Particle, paintField, particles } from './particles';
import { type LinePlume, linePlume, type Outline } from './plume';
import type { WireSim } from './sim';
import type { Ctx, WireOpt } from './types';

/* ---------- 線を横から ---------- */
export function drawWire(cv: HTMLCanvasElement, s: WireSim, c: Ctx, o: WireOpt, parts: Particle[]): void {
  const { g, w, h } = sizeCv(cv),
    T = c.T,
    N = s.N,
    x0 = 46,
    x1 = w - 62,
    y = h * 0.66,
    span = c.top - c.Ta;
  const th = Math.max(14, Math.min(30, (o.shape === 'round' ? o.d : o.t * 4) * 9 + (o.surf === 'pvc' ? 6 : 0)));
  /* 線の上の空気。区間 2 つごとに、その位置の線のプルームの中心の温度で塗る（高さ 5 cm まで） */
  const H = 0.05,
    yTop = y - th / 2,
    hp = yTop - 14,
    pl: LinePlume[] = [];
  for (let i = 0; i < N; i += 2) pl.push(linePlume(s.L.qc(T[i]), s.L.ts(T[i]) - c.Ta, c.Ta, 0, outerOf(s)));
  paintField(
    g,
    { x: x0, y: 14, w: x1 - x0, h: hp },
    pl.length,
    40,
    (i, j) => pl[i].at(0, H * (1 - (j + 0.5) / 40))[0],
    span,
  );
  const plAt = (x: number) => pl[Math.max(0, Math.min(pl.length - 1, Math.floor((x / s.len) * pl.length)))];
  particles(
    g,
    parts,
    70,
    () => ({ x: random() * s.len, y: random() * 0.004 }),
    (x, yy) => [0, Math.max(0.01, plAt(x).at(0, yy)[1])],
    (x, yy) => [x0 + (x / s.len) * (x1 - x0), yTop - (yy / H) * hp],
    (p) => p.y < H,
    c.dt,
  );
  font(g, 13, 500, true);
  g.fillStyle = COL.sink;
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.fillText('5 cm 上まで', x0 + 4, 16);
  /* 端子 */
  g.strokeStyle = COL.sink;
  g.lineWidth = 1.4;
  for (const x of [x0 - 30, x1]) {
    if (o.ends === 'sink') {
      g.fillStyle = COL.sink;
      g.fillRect(x, y - 26, 30, 52);
    } else {
      g.setLineDash([4, 3]);
      g.strokeRect(x + 0.5, y - 26, 29, 52);
      g.setLineDash([]);
    }
  }
  /* 線（区間ごとの温度の色） */
  const cw = (x1 - x0) / N;
  for (let i = 0; i < N; i++) {
    g.fillStyle = heat((T[i] - c.Ta) / span);
    g.fillRect(x0 + i * cw - 0.3, y - th / 2, cw + 0.6, th);
  }
  if (o.surf === 'pvc') {
    g.strokeStyle = COL.ink3;
    g.lineWidth = 3;
    g.strokeRect(x0, y - th / 2 - 1.5, x1 - x0, th + 3);
  }
  g.strokeStyle = COL.grid2;
  g.lineWidth = 1;
  g.strokeRect(x0 + 0.5, y - th / 2 + 0.5, x1 - x0 - 1, th - 1);
  /* 溶けて切れた所 */
  const broken = s.cut !== null && s.tMelt !== null && c.pt >= s.tMelt;
  if (broken && s.cut !== null) {
    const xc = x0 + (s.cut + 1) * cw;
    g.fillStyle = COL.screen;
    g.fillRect(xc - 4, y - th / 2 - 2, 8, th + 4);
    g.strokeStyle = COL.warn;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(xc - 4, y - th / 2 - 2);
    g.lineTo(xc - 4, y + th / 2 + 2);
    g.moveTo(xc + 4, y - th / 2 - 2);
    g.lineTo(xc + 4, y + th / 2 + 2);
    g.stroke();
  }
  /* 放射（局所の放射の大きさで長さを変える） */
  let qmax = 1e-12;
  for (let i = 0; i < N; i++) qmax = Math.max(qmax, s.L.q(T[i]));
  const nA = Math.max(5, Math.min(12, Math.floor((x1 - x0) / 60)));
  g.strokeStyle = COL.ch1;
  g.fillStyle = COL.ch1;
  g.lineWidth = 1.6;
  for (let k = 0; k < nA; k++) {
    const u = (k + 0.5) / nA,
      i = Math.min(N - 1, Math.floor(u * N)),
      x = x0 + u * (x1 - x0),
      qr = s.L.qr(T[i]) / qmax;
    if (qr <= 0.02) continue;
    const len = 8 + 46 * qr;
    arrow(g, x + 8, y + th / 2 + 4, x + 8 + len * 0.3, y + th / 2 + 4 + len, 5);
  }
  /* 端子への伝導 */
  if (o.ends === 'sink') {
    const Gb = ((s.m.k * s.g.A) / s.dx) * 2,
      qt = [Gb * (T[0] - c.Ta), Gb * (T[N - 1] - c.Ta)];
    g.strokeStyle = COL.ink;
    g.fillStyle = COL.ink;
    g.lineWidth = 2;
    const l = 10 + 26 * Math.min(1, Math.max(...qt, 1e-9) / Math.max(((qmax * s.len) / N) * 6, 1e-12));
    if (qt[0] > 1e-6) arrow(g, x0 + l + 6, y + th / 2 + 14, x0 + 4, y + th / 2 + 14, 6);
    if (qt[1] > 1e-6) arrow(g, x1 - l - 6, y + th / 2 + 14, x1 - 4, y + th / 2 + 14, 6);
  }
  /* 最高の値 */
  let im = 0;
  for (let i = 1; i < N; i++) if (T[i] > T[im]) im = i;
  const xm = x0 + (im + 0.5) * cw;
  font(g, 15, 700, true);
  g.fillStyle = COL.ink;
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  label(g, fmtC(T[im]), Math.max(x0 + 30, Math.min(x1 - 30, xm)), yTop - 8);
  font(g, 13, 500, true);
  g.fillStyle = COL.sink;
  g.textAlign = 'left';
  g.textBaseline = 'top';
  const fs = o.f >= 1e6 ? `${o.f / 1e6} MHz` : o.f >= 1e3 ? `${o.f / 1e3} kHz` : `${o.f} Hz`;
  g.fillText(`${Number(o.I.toPrecision(3))} A${o.f && o.I ? ` ${fs}` : ''}・${lenText(s.len)}`, x0, h - 22);
  if (broken && s.cut !== null) {
    g.fillStyle = COL.warn;
    font(g, 15, 700);
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.fillText('溶断', x0 + (s.cut + 1) * cw, y + th / 2 + 22);
  }
  colorbar(g, w - 18, 16, h - 50, c.Ta, c.top);
}

/* ---------- 線の断面のまわりの空気 ---------- */
/** 被覆を含めた線の外形（丸線は半径、角線は幅と高さ） */
const outerOf = (s: WireSim): Outline =>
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
    (i, j) => pl.at(-W / 2 + ((i + 0.5) / 120) * W, yHi - ((j + 0.5) / 150) * (yHi - yLo))[0],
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
