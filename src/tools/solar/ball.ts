/**
 * 上から見た図に置く小さな惑星の球（DOM は絵の置き場のキャンバスだけ）。
 * 光の向きを 5° ごとに丸めて描き、同じ絵を使い回す。模様は遠目に惑星を見分けられるだけの簡単なもの
 */
import type { Vec3 } from '@lib/astro/vec';
import { mix, type RGB, smooth } from './blend';
import type { Id } from './model';

export type Ball = Id | 'ea';
/** なめらかなまだら（0〜1）。周期の違う格子の値を 2 段重ねる */
const hash = (i: number, j: number): number => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const cell = (x: number, y: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smooth(0, 1, x - i);
  const v = smooth(0, 1, y - j);
  return (
    (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  );
};
const spots = (x: number, y: number): number => 0.65 * cell(x, y) + 0.35 * cell(x * 2.3 + 7, y * 2.3 + 3);

/** 球の面の点（右・上・手前）の色。lat は自転軸を少し傾けた緯度の正弦 */
const SKIN: Record<Ball, (x: number, y: number, lat: number) => RGB> = {
  me: (x, y) => mix([150, 144, 138], [186, 178, 168], smooth(0.3, 0.7, spots(x * 3 + 9, y * 3 + 4))),
  ve: (_x, _y, lat) => mix([226, 200, 142], [240, 222, 176], smooth(-0.8, 0.9, Math.sin(lat * 5))),
  ea: (x, y) => {
    const c = mix([44, 104, 178], [98, 138, 80], smooth(0.52, 0.6, spots(x * 1.9 + 12.4, y * 1.9 + 5.2)));
    const cloud = 0.75 * smooth(0.56, 0.74, spots(x * 2.2 + 31, y * 4.4 + 17));
    return mix(mix(c, [240, 244, 248], cloud), [240, 244, 248], smooth(0.84, 0.94, Math.abs(y)));
  },
  ma: (x, y) => {
    const c = mix([206, 104, 62], [146, 70, 48], smooth(0.42, 0.68, spots(x * 2.1 + 3.3, y * 2.6 + 8.1)));
    return mix(c, [240, 230, 222], smooth(0.86, 0.94, y));
  },
  ju: (_x, _y, lat) => mix([228, 208, 176], [168, 112, 76], smooth(0.1, 0.75, Math.sin(lat * 11 + 0.8))),
  sa: (_x, _y, lat) => mix([232, 212, 156], [198, 168, 110], smooth(0.1, 0.9, Math.sin(lat * 9 + 0.4))),
  ur: () => [150, 212, 218],
  ne: () => [86, 126, 214],
};

/** 陰の側に残す明るさ */
const AMB = 0.44;
const cache = new Map<string, HTMLCanvasElement>();
/** 光の向きの刻み（5°） */
const Q = Math.PI / 36;

/** 半径 rad（装置の画素）の球。light は光の来る向き（右・上・手前） */
export function ball(id: Ball, rad: number, light: Vec3): HTMLCanvasElement {
  const az = Math.round(Math.atan2(light[1], light[0]) / Q);
  const el = Math.round(Math.asin(Math.max(-1, Math.min(1, light[2] / Math.hypot(...light)))) / Q);
  const r = Math.max(1, Math.round(rad * 2) / 2);
  const key = `${id} ${r} ${az} ${el}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (cache.size > 900) cache.clear();
  const lx = Math.cos(el * Q) * Math.cos(az * Q);
  const ly = Math.cos(el * Q) * Math.sin(az * Q);
  const lz = Math.sin(el * Q);
  const n = Math.ceil(r) * 2 + 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const c = cv.getContext('2d');
  if (!c) return cv;
  const im = c.createImageData(n, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let x = (i + 0.5 - n / 2) / r;
      let y = (n / 2 - j - 0.5) / r;
      const d = Math.hypot(x, y);
      const a = Math.max(0, Math.min(1, (1 - d) * r + 0.5));
      if (!a) continue;
      if (d > 0.999) {
        x *= 0.999 / d;
        y *= 0.999 / d;
      }
      const z = Math.sqrt(1 - x * x - y * y);
      const mu = x * lx + y * ly + z * lz;
      const k = (AMB + (1 - AMB) * smooth(-0.12, 0.95, mu)) * (0.72 + 0.28 * z);
      const rgb = SKIN[id](x, y, y * 0.96 + x * 0.28);
      const o = (j * n + i) * 4;
      for (let q = 0; q < 3; q++) im.data[o + q] = rgb[q] * k;
      im.data[o + 3] = 255 * a;
    }
  c.putImageData(im, 0, 0);
  cache.set(key, cv);
  return cv;
}
