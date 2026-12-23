/**
 * 線の図（斜め上から見た立体）。線と空気の面は正面を向けて、温度の色をそのまま塗る。
 * 端子台・木の台・電線・切り開いた被覆を周りに足す
 */

import { random } from '@lib/num/rng';
import { fillPoly, MATS, type Mat, rod, SC, sceneBar, shade, slab, stamp, still, tag } from './bench';
import { outerOf } from './fig';
import { arrow, fmtC, font, type G, heat, lenText, sizeCv } from './paint';
import { type Particle, paintField, particles } from './particles';
import { type LinePlume, linePlume } from './plume';
import type { WireSim } from './sim';
import type { Ctx, WireOpt } from './types';

/** 奥行き 1 あたりの、右と上へのずれ */
const DX = 0.42,
  DY = 0.5;
/** 端子台の奥行きの半分の、画面でのずれ。線は端子台の奥行きの真ん中を通る */
const HX = 6,
  HY = 6;
const back = still();

interface Geo {
  x0: number;
  x1: number;
  y: number;
  th: number;
  /** 台の上の面の手前と奥の高さ、下の端 */
  yf: number;
  yb: number;
  yl: number;
}
/** 端子台の手前の面の幅と、面の上下 */
const PW = 30;
function drawBack(g: G, w: number, h: number, q: Geo): void {
  g.fillStyle = MATS.wall[0];
  g.fillRect(0, 0, w, h);
  /* 奥の机 */
  g.fillStyle = MATS.mat[1];
  g.fillRect(0, q.yb - 6, w, h);
  /* 木の台 */
  const bx0 = q.x0 - PW - 8,
    bx1 = q.x1 + PW + 2,
    dep = (q.yf - q.yb) / DY;
  fillPoly(
    g,
    [
      [bx0 + 6, q.yl],
      [bx1 + 22, q.yl],
      [bx1 + dep * DX + 22, q.yb + 14],
      [bx1, q.yb + 14],
    ],
    '#12161a',
  );
  slab(g, 'wood', bx0, q.yf, bx1, q.yl, dep * DX, q.yf - q.yb);
  /* 木目 */
  g.strokeStyle = shade(MATS.wood[0], -0.14);
  g.lineWidth = 1;
  g.beginPath();
  for (const u of [0.24, 0.52, 0.78]) {
    const y = q.yf + (q.yb - q.yf) * u,
      d = dep * u * DX;
    g.moveTo(bx0 + d + 2, y);
    g.bezierCurveTo(bx0 + d + (bx1 - bx0) * 0.3, y - 3, bx0 + d + (bx1 - bx0) * 0.6, y + 3, bx1 + d - 2, y);
  }
  g.stroke();
  /* 線の影 */
  const ys = (q.yf + q.yb) / 2,
    t = Math.min(7, q.th * 0.35);
  fillPoly(
    g,
    [
      [q.x0, ys - t / 2],
      [q.x1, ys - t / 2],
      [q.x1, ys + t / 2],
      [q.x0, ys + t / 2],
    ],
    shade(MATS.wood[0], -0.34),
  );
}
/** 端子台。線の端を挟み、外側から電源の電線が入る。cool が偽なら、熱を逃がさない陶器の台にする */
function drawPost(g: G, q: Geo, right: boolean, cool: boolean, w: number): void {
  const m: Mat = cool ? 'metal' : 'cera',
    a = (right ? q.x1 : q.x0 - PW) - HX,
    b = a + PW,
    top = q.y - Math.max(24, q.th / 2 + 12) + HY,
    bot = q.yf - 5;
  /* 電源の電線 */
  const yw = q.y + 4;
  if (!right)
    rod(
      g,
      [
        [a + 6, yw],
        [-6, yw + 4],
      ],
      11,
      'red',
      'butt',
    );
  /* 足元の影 */
  fillPoly(
    g,
    [
      [a + 3, bot],
      [b + 14, bot],
      [b + 26, bot - 12],
      [b, bot - 12],
    ],
    shade(MATS.wood[0], -0.4),
  );
  slab(g, m, a, top, b, bot, 2 * HX, 2 * HY);
  if (right) {
    /* 右の横の面の口から、黒い電線が出る */
    g.fillStyle = shade(MATS[m][2], -0.45);
    g.beginPath();
    g.ellipse(b + HX, yw - 2, 3.6, 9, 0, 0, Math.PI * 2);
    g.fill();
    rod(
      g,
      [
        [b + HX, yw - 2],
        [w + 6, yw + 2],
      ],
      11,
      'black',
      'butt',
    );
  }
  /* 締めるねじ */
  const cx = (a + b) / 2 + HX,
    cy = top - HY,
    [t, f, d] = MATS.brass;
  g.fillStyle = f;
  g.fillRect(cx - 9, cy - 7, 18, 7);
  g.beginPath();
  g.ellipse(cx, cy, 9, 4, 0, 0, Math.PI);
  g.fill();
  g.fillStyle = shade(f, 0.18);
  g.fillRect(cx - 6, cy - 7, 5, 10.2);
  g.fillStyle = d;
  g.fillRect(cx + 5, cy - 7, 4, 8.6);
  g.fillStyle = t;
  g.beginPath();
  g.ellipse(cx, cy - 7, 9, 4, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = d;
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(cx - 6, cy - 6);
  g.lineTo(cx + 6, cy - 8);
  g.stroke();
  if (right) return;
  /* 線の入る口（左の台だけ見える） */
  const hh = q.th / 2;
  fillPoly(
    g,
    [
      [b + 1.5, q.y - hh + 1.5],
      [b + 2 * HX - 1.5, q.y - hh - 4],
      [b + 2 * HX - 1.5, q.y + hh + 0.5],
      [b + 1.5, q.y + hh + 5],
    ],
    shade(MATS[m][2], -0.45),
  );
}
export function drawWire(cv: HTMLCanvasElement, s: WireSim, c: Ctx, o: WireOpt, parts: Particle[]): void {
  const { g, w, h } = sizeCv(cv),
    T = c.T,
    N = s.N,
    x0 = 50,
    x1 = w - 76,
    y = h * 0.62,
    span = c.top - c.Ta,
    pvc = o.surf === 'pvc';
  const th = Math.max(14, Math.min(28, (o.shape === 'round' ? o.d : o.t * 4) * 9 + (pvc ? 4 : 0))),
    q: Geo = { x0, x1, y, th, yf: h - 26, yb: h - 58, yl: h - 5 };
  stamp(g, back, `w${th}`, w, h, (k) => drawBack(k, w, h, q));
  /* 線の上の空気（高さ 5 cm まで） */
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
    (j) => (i) => pl[i].at(0, H * (1 - (j + 0.5) / 40))[0],
    span,
  );
  /* 1 cm ごとの目盛り */
  g.strokeStyle = SC.sub;
  g.lineWidth = 1;
  g.beginPath();
  for (let k = 0; k <= 5; k++) {
    const yy = Math.round(yTop - (hp * k) / 5) + 0.5;
    g.moveTo(x0, yy);
    g.lineTo(x0 + (k === 5 ? 12 : 6), yy);
  }
  g.moveTo(x0 + 0.5, 14);
  g.lineTo(x0 + 0.5, yTop);
  g.stroke();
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
    SC.air,
  );
  font(g, 13, 500, true);
  g.textAlign = 'left';
  g.textBaseline = 'top';
  tag(g, '5 cm 上', x0 + 16, 8, SC.sub);
  drawPost(g, q, false, o.ends === 'sink', w);

  /* 線。区間の温度をなめらかにつないで塗る。溶けた所は丸い玉になって離れる */
  const cw = (x1 - x0) / N,
    broken = s.cut !== null && s.tMelt !== null && c.pt >= s.tMelt,
    xc = s.cut === null ? 0 : x0 + (s.cut + 1) * cw,
    ball = th * 0.62,
    gap = ball + 5,
    gr = g.createLinearGradient(x0, 0, x1, 0);
  for (let i = 0; i < N; i++) gr.addColorStop((i + 0.5) / N, heat((T[i] - c.Ta) / span));
  const spans: [number, number][] = broken
    ? [
        [x0, xc - gap],
        [xc + gap, x1],
      ]
    : [[x0, x1]];
  for (const [a, b] of spans) {
    if (b <= a) continue;
    if (pvc) {
      /* 手前を切り開いた被覆。上と下の縁に厚みが見える */
      const e = 6,
        a1 = a + (a === x0 ? 22 : 8),
        b1 = b - (b === x1 ? 18 : 8);
      /* 端の近くで溶けて残りが短いときは、被覆も残らない */
      if (b1 > a1) {
        g.fillStyle = '#7b858c';
        g.fillRect(a1, y - th / 2 - e, b1 - a1, th + 2 * e);
        g.fillStyle = '#a3adb3';
        g.fillRect(a1, y - th / 2 - e, b1 - a1, e * 0.55);
        g.fillStyle = '#4f595f';
        g.fillRect(a1, y + th / 2 + e * 0.35, b1 - a1, e * 0.65);
      }
    }
    g.fillStyle = gr;
    g.fillRect(a, y - th / 2, b - a, th);
    if (!pvc) {
      g.fillStyle = SC.edge;
      g.fillRect(a, y + th / 2, b - a, 1.2);
    }
  }
  if (broken) {
    g.fillStyle = gr;
    for (const x of [xc - gap, xc + gap]) {
      /* 端子の中まで溶けた側には、線も玉も残らない */
      if (x <= x0 || x >= x1) continue;
      g.beginPath();
      g.arc(x, y, ball, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = SC.warn;
      g.lineWidth = 2;
      g.beginPath();
      const a = x < xc ? 0 : Math.PI;
      g.arc(x, y, ball, a - 1.1, a + 1.1);
      g.stroke();
    }
  }
  drawPost(g, q, true, o.ends === 'sink', w);
  /* 放射（局所の放射の大きさで長さを変える） */
  let qmax = 1e-12;
  for (let i = 0; i < N; i++) qmax = Math.max(qmax, s.L.q(T[i]));
  const yb = y + th / 2 + (pvc ? 7 : 0),
    Gb = ((s.m.k * s.g.A) / s.dx) * 2,
    qt = [Gb * (T[0] - c.Ta), Gb * (T[N - 1] - c.Ta)],
    cl = 10 + 26 * Math.min(1, Math.max(...qt, 1e-9) / Math.max(((qmax * s.len) / N) * 6, 1e-12)),
    /** 端子への矢印のある所（放射の矢印を重ねない） */
    clear = o.ends === 'sink' && Math.max(...qt) > 1e-6 ? cl + 18 : 6,
    xa = x0 + clear,
    xb = x1 - clear - 18,
    nA = Math.max(4, Math.min(12, Math.round((xb - xa) / 54)));
  for (const [col, lw, sz] of [
    [SC.edge, 4, 7],
    [SC.rad, 1.8, 5],
  ] as const) {
    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = lw;
    for (let k = 0; k < nA; k++) {
      const x = xa + (k / (nA - 1)) * (xb - xa),
        i = Math.min(N - 1, Math.floor(((x - x0) / (x1 - x0)) * N)),
        qr = s.L.qr(T[i]) / qmax;
      if (qr <= 0.02) continue;
      const len = 8 + 46 * qr;
      arrow(g, x, yb + 4, x + len * 0.3, yb + 4 + len, sz);
    }
  }
  /* 端子への伝導 */
  if (o.ends === 'sink') {
    const ya = yb + 12;
    for (const [col, lw, sz] of [
      [SC.edge, 5, 9],
      [SC.ink, 2.2, 7],
    ] as const) {
      g.strokeStyle = col;
      g.fillStyle = col;
      g.lineWidth = lw;
      if (qt[0] > 1e-6) arrow(g, x0 + cl + 12, ya, x0 + 10, ya, sz);
      if (qt[1] > 1e-6) arrow(g, x1 - cl - 12, ya, x1 - 10, ya, sz);
    }
  }
  /* 最高の値 */
  let im = 0;
  for (let i = 1; i < N; i++) if (T[i] > T[im]) im = i;
  const xm = x0 + (im + 0.5) * cw;
  font(g, 15, 700, true);
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  tag(g, fmtC(T[im]), Math.max(x0 + 36, Math.min(x1 - 36, xm)), yTop - (pvc ? 12 : 7));
  /* 台の手前の面に電流と長さ */
  font(g, 13, 500, true);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const fs = o.f >= 1e6 ? `${o.f / 1e6} MHz` : o.f >= 1e3 ? `${o.f / 1e3} kHz` : `${o.f} Hz`;
  g.fillStyle = SC.ink;
  g.fillText(
    `${Number(o.I.toPrecision(3))} A${o.f && o.I ? ` ${fs}` : ''}・${lenText(s.len)}`,
    x0 - PW,
    (q.yf + q.yl) / 2 + 1,
  );
  if (broken) {
    font(g, 15, 700);
    g.textAlign = 'center';
    g.textBaseline = 'top';
    tag(g, '溶断', Math.max(x0 + 24, Math.min(x1 - 24, xc)), y + th / 2 + 14, SC.warn);
  }
  sceneBar(g, w, h, h - 48, c.Ta, c.top, true);
}
