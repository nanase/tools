/** 配線の発熱のページの図: 線の断面の電流密度（切り口をこちらへ向けた電線）と、熱の行き先 */

import { mix } from '@lib/gfx/color';
import { fillPoly, jcol, MATS, METAL, type P2, SC, shade, tag } from './bench';
import { COL, font, heat, lenText, sizeCv } from './paint';
import type { Bal, WireSim } from './sim';
import type { Ctx, WireOpt } from './types';
import { acFactor, rhoAt, roundJ, skinDepth } from './wire';

/** 被覆の面の色 [明るい・中間・暗い] */
const SKIN = ['#a3adb3', '#7b858c', '#4f595f'] as const;
/** 角線の見た目の幅と高さ [px] */
function rectSize(ww: number, tt: number, R: number): [number, number] {
  const ar = ww / tt;
  return [ar >= 1 ? R * 2 : (R * 2) / Math.min(8, 1 / ar), ar >= 1 ? Math.max(8, (R * 2) / Math.min(ar, 40)) : R * 2];
}
/** 線の断面。切り口には電流密度の色をそのまま塗り、陰影は切り口の外だけに付ける */
export function drawXs(cv: HTMLCanvasElement, s: WireSim, c: Ctx, o: WireOpt, mat: string): void {
  const { g, w, h } = sizeCv(cv);
  let mx = Number.NEGATIVE_INFINITY;
  for (const v of c.T) mx = Math.max(mx, v);
  const rho = rhoAt(s.m, mx),
    dl = skinDepth(rho, o.f),
    pvc = o.surf === 'pvc',
    R = Math.min(w * 0.3, h * 0.34),
    cx = w * 0.36,
    cy = h * 0.5,
    /* 奥へ延びる向き */
    ux = 0.94,
    uy = -0.34,
    L = w,
    m = METAL[mat] ?? METAL.cu;
  g.fillStyle = MATS.wall[0];
  g.fillRect(0, 0, w, h);
  const at = (d: number): P2 => [cx + ux * d, cy + uy * d];
  if (s.g.shape === 'round') {
    const a = s.g.d / 2,
      nx = -uy,
      ny = ux;
    /* 軸に沿った筋。v は −1（上の縁）〜 1（下の縁） */
    const strip = (d0: number, d1: number, r: number, v0: number, v1: number, col: string) => {
      const [p, q] = [at(d0), at(d1)];
      fillPoly(
        g,
        [
          [p[0] + nx * r * v0, p[1] + ny * r * v0],
          [q[0] + nx * r * v0, q[1] + ny * r * v0],
          [q[0] + nx * r * v1, q[1] + ny * r * v1],
          [p[0] + nx * r * v1, p[1] + ny * r * v1],
        ],
        col,
      );
    };
    const body = (d0: number, d1: number, r: number, k: readonly [string, string, string]) => {
      strip(d0, d1, r, -1, 1, k[1]);
      strip(d0, d1, r, -0.8, -0.48, k[0]);
      strip(d0, d1, r, 0.4, 1, k[2]);
      strip(d0, d1, r, 0.78, 1, shade(k[2], -0.22));
    };
    body(0, L, R, m);
    if (pvc) {
      /* 端をむいた被覆 */
      const d = R * 0.95,
        r = R * 1.22,
        [px, py] = at(d);
      body(d, L, r, SKIN);
      g.fillStyle = '#c3cacd';
      g.beginPath();
      g.arc(px, py, r, 0, Math.PI * 2);
      g.fill();
      g.save();
      g.beginPath();
      g.arc(px, py, R, 0, Math.PI * 2);
      g.clip();
      body(0, d + R, R, m);
      g.restore();
      body(0, d, R, m);
    }
    /* 切り口。電流密度の色をそのまま塗る */
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    for (let k = 0; k <= 40; k++) gr.addColorStop(k / 40, jcol(roundJ(a, dl, (k / 40) * a)));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = shade(m[0], 0.25);
    g.lineWidth = 1.6;
    g.stroke();
    if (Number.isFinite(dl) && dl < a) {
      g.strokeStyle = SC.ink;
      g.setLineDash([4, 3]);
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(cx, cy, R * (1 - dl / a), 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }
  } else {
    const ww = s.g.w,
      tt = s.g.t,
      [W, H] = rectSize(ww, tt, R),
      box = (d0: number, e: number, k: readonly [string, string, string]) => {
        const [px, py] = at(d0),
          x0 = px - W / 2 - e,
          x1 = px + W / 2 + e,
          y0 = py - H / 2 - e,
          y1 = py + H / 2 + e,
          dx = ux * L,
          dy = uy * L;
        fillPoly(
          g,
          [
            [x0, y0],
            [x0 + dx, y0 + dy],
            [x1 + dx, y0 + dy],
            [x1, y0],
          ],
          k[0],
        );
        fillPoly(
          g,
          [
            [x1, y0],
            [x1 + dx, y0 + dy],
            [x1 + dx, y1 + dy],
            [x1, y1],
          ],
          k[2],
        );
        return [x0, y0, x1, y1] as const;
      };
    if (pvc) {
      const d = R * 0.95,
        [x0, y0, x1, y1] = box(d, 7, SKIN);
      g.fillStyle = '#c3cacd';
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
      /* むいた所の導体 */
      const [px, py] = at(d),
        q: P2[] = [
          [cx - W / 2, cy - H / 2],
          [px - W / 2, py - H / 2],
          [px + W / 2, py - H / 2],
          [px + W / 2, py + H / 2],
          [cx + W / 2, cy + H / 2],
          [cx + W / 2, cy - H / 2],
        ];
      fillPoly(g, [q[0], q[1], q[2], q[5]], m[0]);
      fillPoly(g, [q[5], q[2], q[3], q[4]], m[2]);
    } else box(0, 0, m);
    const x0 = cx - W / 2,
      y0 = cy - H / 2,
      nx = 80,
      ny = Math.max(4, Math.round(nx / Math.min(Math.max(ww / tt, 1), 20)));
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const px = ((i + 0.5) / nx) * ww,
          py = ((j + 0.5) / ny) * tt,
          dd = Math.min(px, ww - px, py, tt - py);
        g.fillStyle = jcol(Number.isFinite(dl) ? Math.exp(-dd / dl) : 1);
        g.fillRect(x0 + (i / nx) * W, y0 + (j / ny) * H, W / nx + 0.5, H / ny + 0.5);
      }
    g.strokeStyle = shade(m[0], 0.25);
    g.lineWidth = 1.4;
    g.strokeRect(x0, y0, W, H);
  }
  font(g, 13, 500, true);
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  const text = o.f ? `表皮の深さ ${lenText(dl)}・抵抗 ×${acFactor(s.g, rho, o.f).toFixed(2)}` : '直流 一様',
    half = g.measureText(text).width / 2;
  tag(g, text, Math.min(w - half - 8, Math.max(half + 8, cx)), h - 5, SC.sub);
}
export function drawBal(cv: HTMLCanvasElement, b: Bal): void {
  const { g, w } = sizeCv(cv),
    gen = b.gen,
    out = b.conv + b.rad + b.term,
    store = gen - out;
  const x0 = 12,
    W = w - 24,
    ref = Math.max(gen, out, 1e-12),
    stc = mix(COL.screen, heat(0.75), 0.35);
  const rows: [string, [number, string][]][] = [
    ['発熱', [[gen, heat(0.75)]]],
    [
      '行き先',
      [
        [b.conv, COL.ch2],
        [b.rad, COL.ch1],
        [b.term, COL.ink3],
        [Math.max(0, store), stc],
      ],
    ],
  ];
  font(g, 13, 700);
  g.textBaseline = 'middle';
  rows.forEach(([name, parts], r) => {
    const y = 26 + r * 56;
    g.fillStyle = COL.ink;
    g.textAlign = 'left';
    g.fillText(name, x0, y - 16);
    let x = x0;
    for (const [v, col] of parts) {
      const ww = (v / ref) * W;
      g.fillStyle = col;
      g.fillRect(x, y - 6, Math.max(0, ww), 20);
      x += ww;
    }
    g.strokeStyle = COL.grid2;
    g.lineWidth = 1;
    g.strokeRect(x0 + 0.5, y - 6.5, W - 1, 21);
  });
  font(g, 13, 500, true);
  g.textAlign = 'left';
  /* 発熱があれば発熱に対する割合、電流が止まった後は W */
  const pct = (v: number) =>
    gen > 0
      ? `${Math.round((v / gen) * 100)} %`
      : v < 1
        ? `${Number((v * 1e3).toPrecision(2))} mW`
        : `${Number(v.toPrecision(2))} W`;
  const items: [string, number, string][] = [
    ['対流', b.conv, COL.ch2],
    ['放射', b.rad, COL.ch1],
    ['端子', b.term, COL.ink3],
    [store >= 0 ? '温度上昇' : '冷却', Math.abs(store), stc],
  ];
  items.forEach(([n, v, col], k) => {
    const x = x0 + (k % 2) * (W / 2),
      y = 128 + Math.floor(k / 2) * 22;
    g.fillStyle = col;
    g.fillRect(x, y - 5, 10, 10);
    g.fillStyle = COL.sink;
    g.fillText(`${n} ${pct(v)}`, x + 15, y);
  });
  g.textAlign = 'right';
  g.fillText(gen < 1 ? `${Number((gen * 1e3).toPrecision(3))} mW` : `${Number(gen.toPrecision(3))} W`, x0 + W, 10);
}
