/** 配線の発熱のページの図: 線の断面の電流密度と、熱の行き先 */

import { mix } from '@lib/gfx/color';
import { COL, font, heat, lenText, sizeCv } from './paint';
import type { Bal, WireSim } from './sim';
import type { Ctx, WireOpt } from './types';
import { acFactor, rhoAt, roundJ, skinDepth } from './wire';

export function drawXs(cv: HTMLCanvasElement, s: WireSim, c: Ctx, o: WireOpt): void {
  const { g, w, h } = sizeCv(cv);
  let mx = Number.NEGATIVE_INFINITY;
  for (const v of c.T) mx = Math.max(mx, v);
  const rho = rhoAt(s.m, mx),
    dl = skinDepth(rho, o.f),
    cx = w / 2,
    cy = h / 2 - 8,
    R = Math.min(w, h) * 0.36;
  const jcol = (u: number) => mix(COL.screen, COL.ch2, 0.12 + 0.88 * Math.max(0, Math.min(1, u)));
  if (s.g.shape === 'round') {
    const a = s.g.d / 2,
      n = 60;
    for (let k = n; k >= 1; k--) {
      g.fillStyle = jcol(roundJ(a, dl, (k / n) * a));
      g.beginPath();
      g.arc(cx, cy, (k / n) * R, 0, Math.PI * 2);
      g.fill();
    }
    if (o.surf === 'pvc') {
      g.strokeStyle = COL.ink3;
      g.lineWidth = 6;
      g.beginPath();
      g.arc(cx, cy, R + 5, 0, Math.PI * 2);
      g.stroke();
    }
    if (Number.isFinite(dl) && dl < a) {
      g.strokeStyle = COL.ink;
      g.setLineDash([4, 3]);
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(cx, cy, R * (1 - dl / a), 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }
  } else {
    const ww = s.g.w,
      tt = s.g.t,
      ar = ww / tt,
      W = ar >= 1 ? R * 2 : (R * 2) / Math.min(8, 1 / ar),
      H = ar >= 1 ? Math.max(6, (R * 2) / Math.min(ar, 40)) : R * 2,
      x0 = cx - W / 2,
      y0 = cy - H / 2,
      nx = 80,
      ny = Math.max(4, Math.round(nx / Math.min(Math.max(ar, 1), 20)));
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const px = ((i + 0.5) / nx) * ww,
          py = ((j + 0.5) / ny) * tt,
          dd = Math.min(px, ww - px, py, tt - py);
        g.fillStyle = jcol(Number.isFinite(dl) ? Math.exp(-dd / dl) : 1);
        g.fillRect(x0 + (i / nx) * W, y0 + (j / ny) * H, W / nx + 0.5, H / ny + 0.5);
      }
    if (o.surf === 'pvc') {
      g.strokeStyle = COL.ink3;
      g.lineWidth = 5;
      g.strokeRect(x0 - 4, y0 - 4, W + 8, H + 8);
    }
  }
  font(g, 13, 500, true);
  g.fillStyle = COL.sink;
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  const k = acFactor(s.g, rho, o.f);
  g.fillText(o.f ? `表皮の深さ ${lenText(dl)}・抵抗 ×${k.toFixed(2)}` : '直流 一様', cx, h - 4);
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
