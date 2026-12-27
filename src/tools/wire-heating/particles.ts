/** 配線の発熱のページの空気の図の道具: 温度の場の塗りと、昇る粒 */

import { random } from '@lib/num/rng';
import { type Box, COL, type G, heatTo } from './paint';

/** 粒の動きは実際の 1/10 */
const SLOW = 0.1;
export interface Particle {
  x: number;
  y: number;
  a: number;
}
const fieldCv = typeof document === 'undefined' ? null : document.createElement('canvas');
/** 温度上昇の場を、濃さの変わる熱の色で塗る。fn(行)(列) → 温度上昇 */
export function paintField(
  g: G,
  box: Box,
  nx: number,
  ny: number,
  fn: (j: number) => (i: number) => number,
  span: number,
): void {
  if (!fieldCv) return;
  fieldCv.width = nx;
  fieldCv.height = ny;
  const c = fieldCv.getContext('2d') as G,
    im = c.createImageData(nx, ny);
  for (let j = 0; j < ny; j++) {
    const row = fn(j);
    for (let i = 0; i < nx; i++) {
      const u = row(i) / Math.max(1e-9, span),
        k = (j * nx + i) * 4,
        a = Math.round(255 * Math.min(1, u * 2.4));
      /* 透明なセルは色も要らない */
      if (a <= 0) continue;
      heatTo(im.data, k, u);
      im.data[k + 3] = a;
    }
  }
  c.putImageData(im, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(fieldCv, box.x, box.y, box.w, box.h);
}
/** 粒を動かして描く。vel(x, y) → [vx, vy]（m/s、y は上向き）。alive が偽なら生まれ直す */
export function particles(
  g: G,
  list: Particle[],
  n: number,
  spawn: () => { x: number; y: number },
  vel: (x: number, y: number) => [number, number],
  toPx: (x: number, y: number) => [number, number],
  alive: (p: Particle) => boolean,
  dt: number,
  col = COL.ch2,
): void {
  while (list.length < n) list.push({ ...spawn(), a: random() * 2 });
  g.fillStyle = col;
  for (let k = list.length - 1; k >= 0; k--) {
    const p = list[k],
      [vx, vy] = vel(p.x, p.y);
    p.x += vx * dt * SLOW;
    p.y += vy * dt * SLOW;
    p.a += dt;
    if (!alive(p) || p.a > 8) {
      list[k] = { ...spawn(), a: 0 };
      continue;
    }
    const [X, Y] = toPx(p.x, p.y);
    g.globalAlpha = Math.min(1, p.a * 2);
    g.beginPath();
    g.arc(X, Y, 1.6, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}
