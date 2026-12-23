/** 立体の LED のまわりの光の明るさの表。屈折した光の道を、LED の軸のまわりに回して足す */
import { clamp } from '@lib/num/clamp';
import { parkMiller } from '@lib/num/rng';
import { trace } from './optics';

/** 表の画素の数（軸からの距離・高さ）と、表が表す範囲。長さは絵の 100 目盛り */
export const FIELD = { w: 96, h: 150, radius: 3.2, height: 5, base: 0.4 };
const RAYS = 5000,
  STEP = 0.03;

export function lightField(): Float32Array {
  const { w, h } = FIELD,
    dr = FIELD.radius / w,
    dy = FIELD.height / h,
    out = new Float32Array(w * h),
    rnd = parkMiller(7);
  for (let i = 0; i < RAYS; i++) {
    const angle = ((i + rnd()) / RAYS) * 1.5,
      ray = trace(203 + 14 * rnd(), angle);
    if (!ray) continue;
    const power = (ray.weight * Math.sin(angle) * STEP) / RAYS;
    for (let j = 1; j < ray.points.length; j++) {
      const [ax, ay] = ray.points[j - 1],
        [bx, by] = ray.points[j],
        len = Math.hypot(bx - ax, by - ay) / 100,
        outside = j === ray.points.length - 1;
      for (let s = rnd() * STEP; s < len; s += STEP) {
        const r = Math.abs(ax + ((bx - ax) * s) / len - 210) / 100,
          y = (300 - ay - ((by - ay) * s) / len) / 100 + FIELD.base,
          u = Math.floor(r / dr),
          v = Math.floor(y / dy);
        if (u >= w || v < 0 || v >= h) break;
        out[v * w + u] += ((outside ? 1 : 0.35) * power) / (Math.max(r, 0.06) * dr * dy);
      }
    }
  }
  /* 表の端で光が急に切れて見えないように弱める */
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++)
      out[v * w + u] *= 0.2 * (1 - clamp((v / h - 0.5) / 0.48, 0, 1)) ** 1.5 * (1 - clamp((u / w - 0.6) / 0.38, 0, 1));
  return out;
}
