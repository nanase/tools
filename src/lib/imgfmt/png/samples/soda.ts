/** イラスト: 喫茶店のクリームソーダとプリン。ソーダ・氷・ガラス・影は半透明 */
import { xorshift32 } from '@lib/num/rng';
import { Ink } from './ink';

export const SODA_W = 384;
export const SODA_H = 288;
const W = SODA_W,
  H = SODA_H;
const [, SH, GL, S1, S2, S3, IC, C1, C2, R1, R2, WH, GR, P1, P2, CA] = Array.from({ length: 16 }, (_, i) => i);
const PAL = [
  [0, 0, 0, 0],
  [30, 34, 60, 92],
  [255, 255, 255, 150],
  [128, 232, 150, 176],
  [58, 198, 118, 200],
  [18, 142, 96, 224],
  [214, 255, 226, 208],
  [255, 246, 220, 255],
  [240, 214, 168, 255],
  [228, 58, 66, 255],
  [158, 28, 52, 255],
  [255, 255, 255, 255],
  [176, 190, 206, 255],
  [255, 214, 104, 255],
  [236, 170, 62, 255],
  [124, 62, 30, 255],
] as const;

export function soda(): Uint8ClampedArray {
  const k = new Ink(W, H, PAL),
    r = xorshift32(21),
    cx = 112;
  /* 台に落ちる影 */
  k.ell(cx + 46, 262, 96, 13, SH);
  k.ell(284, 257, 90, 15, SH);

  /* ---------- ソーダ ---------- */
  const rim = 84,
    bot = 218,
    /** グラスの半径 */
    rad = (y: number): number => {
      const t = Math.min(1, Math.max(0, (y - rim) / (bot - rim)));
      return 57 - 7 * t + 5 * Math.sin(t * Math.PI) - 24 * t ** 5;
    };
  const liquid = rim + 14;
  /* 台座 */
  k.ell(cx, 252, 43, 10, GR);
  k.ell(cx, 250, 43, 10, GL);
  k.ell(cx - 6, 249, 30, 5.6, WH);
  k.ell(cx - 3, 250, 28, 5.4, GL);
  k.shade(cx - 40, bot, cx + 40, 250, (x, y) => {
    const t = (y - bot) / 32,
      w = 8 + 27 * t ** 5 + 18 * (1 - t) ** 5,
      u = (x - cx) / w;
    if (Math.abs(u) > 1) return -1;
    if (Math.abs(u) > 1 - 1.4 / w) return GR;
    return u < -0.72 || (u > -0.38 && u < -0.1) ? WH : u > 0.6 ? GR : GL;
  });
  /* ソーダの本体。奥行きを 3 段の濃さで見せる */
  k.shade(cx - 64, liquid, cx + 64, bot + 12, (x, y) => {
    const w = rad(Math.min(y, bot)) - 3,
      u = (x - cx) / w,
      end = bot + 4 * Math.sqrt(Math.max(0, 1 - u * u));
    if (Math.abs(u) > 1 || y > end) return -1;
    const deep = (y - liquid) / (bot - liquid) + 0.14 * u + 0.03 * Math.sin(x * 0.12 + y * 0.07);
    return deep > 0.78 ? S3 : deep > 0.3 ? S2 : S1;
  });
  /* 氷 */
  for (const [ix, iy, s, a] of [
    [-24, 124, 21, 0.3],
    [16, 132, 22, -0.42],
    [-10, 160, 20, 0.75],
    [22, 170, 17, 0.2],
  ] as const) {
    const c = Math.cos(a),
      n = Math.sin(a);
    k.shade(cx + ix - 34, iy - 34, cx + ix + 34, iy + 34, (x, y) => {
      const dx = x - cx - ix,
        dy = y - iy,
        u = (dx * c + dy * n) / s,
        v = (-dx * n + dy * c) / s,
        m = Math.max(Math.abs(u), Math.abs(v));
      if (m > 1.09 || Math.hypot(u, v) > 1.36) return -1;
      if (m > 1 || Math.hypot(u, v) > 1.27) return S3;
      if (m > 0.88) return IC;
      if (u < -0.4 && v < 0.55 && v > -0.62 && u > -0.62) return WH;
      if (v < -0.52) return IC;
      return u + v > 0.5 ? S2 : u + v > -0.35 ? S1 : IC;
    });
  }
  /* ストロー（ソーダの中は屈折で少しずれ、緑に色づく） */
  k.shade(cx - 60, 2, cx + 90, bot, (x, y) => {
    const inside = y > liquid + 3,
      mid = cx + 66 - (y - 6) * 0.36 + (inside ? 5 : 0),
      u = (x - mid) / 7.5;
    if (Math.abs(u) > 1 || y > bot - 26 || y < 9) return -1;
    const s = Math.floor((y + u * 5) / 11) % 2;
    if (inside) return s ? S3 : u < 0.2 ? IC : S1;
    return s ? (u > 0.35 ? R2 : R1) : u > 0.35 ? GR : WH;
  });
  /* 泡 */
  for (let i = 0; i < 74; i++) {
    const y = liquid + 14 + r() * (bot - liquid - 16),
      x = cx + (r() * 2 - 1) * (rad(y) - 9),
      q = 1 + r() * 2.2;
    k.ell(x, y, q, q, IC);
    if (q > 2) k.ell(x + 0.6, y + 0.6, q - 1.2, q - 1.2, S2);
  }
  /* 液面 */
  k.ell(cx, liquid, rad(liquid) - 3, 9.5, S1);
  k.ell(cx, liquid + 1, rad(liquid) - 7, 7.4, IC);
  k.ell(cx + 1, liquid + 2, rad(liquid) - 10, 6.4, S1);

  /* アイスクリーム */
  const ax = cx - 12,
    ay = 76,
    ar = 35;
  k.shade(ax - 42, ay - 40, ax + 44, liquid + 8, (x, y) => {
    const a = Math.atan2(y - ay, x - ax),
      q = ar + 1.4 * Math.sin(a * 9) + 0.9 * Math.sin(a * 17 + 1),
      d = Math.hypot(x - ax, (y - ay) * (y > ay ? 0.86 : 1));
    if (d > q) return -1;
    const l = (-(x - ax) * 0.6 - (y - ay) * 0.8) / ar,
      crag = 0.13 * Math.sin(x * 0.5 + y * 0.22) + 0.1 * Math.sin(y * 0.62 - x * 0.3);
    /* 液に沈んだ所は溶けて緑と混ざる */
    if (y > liquid + 1 + 1.6 * Math.sin(x * 0.4)) return IC;
    return l + crag < -0.36 ? C2 : l + crag > 0.62 ? WH : C1;
  });
  for (let i = 0; i < 26; i++) k.dot(Math.round(ax - 26 + r() * 52), Math.round(ay - 22 + r() * 44), P2);
  /* さくらんぼ */
  const cherry = (x: number, y: number, q: number, lean: number): void => {
    for (let t = 0; t < 1; t += 0.02) k.rect(Math.round(x + lean * t * t), Math.round(y - q * 0.6 - t * 23), 2, 2, S3);
    k.ell(x + lean, y - q * 0.6 - 23, 3.4, 2, CA);
    k.ell(x, y, q, q, (a, b) => ((a - x) * 0.7 + (b - y) * 0.7 > q * 0.34 ? R2 : R1));
    k.ell(x - q * 0.36, y - q * 0.4, q * 0.26, q * 0.2, WH);
  };
  cherry(ax + 9, ay - 37, 11, 13);

  /* グラスの縁と、映り込む窓の光 */
  k.shade(cx - 64, rim - 12, cx + 64, bot, (x, y, now) => {
    const w = rad(Math.min(bot, y)),
      u = (x - cx) / w,
      e = ((x - cx) / rad(rim)) ** 2 + ((y - rim) / 9) ** 2,
      ei = ((x - cx) / (rad(rim) - 2.6)) ** 2 + ((y - rim) / 7) ** 2;
    if (e < 1 && ei > 1 && (y > rim || now === 0)) return y > rim + 5 ? WH : GR;
    if (y < rim || Math.abs(u) > 1) return -1;
    if (Math.abs(u) > 1 - 1.3 / w) return GR;
    if (Math.abs(u) > 1 - 3.4 / w) return u < 0 ? WH : GL;
    if (y > liquid + 6 && u > -0.86 && u < -0.74 && y < bot - 18) return WH;
    if (y > liquid + 16 && u > -0.68 && u < -0.64 && y < bot - 48) return IC;
    if (y > liquid + 30 && u > 0.8 && u < 0.86 && y < bot - 26) return IC;
    return now === 0 ? GL : -1;
  });
  /* 結露のしずく */
  for (const [u, y, q] of [
    [0.3, 196, 2.4],
    [0.58, 150, 2],
    [-0.3, 204, 2],
    [0.5, 186, 1.6],
    [-0.52, 182, 1.8],
  ] as const) {
    const x = cx + u * rad(y);
    k.ell(x, y, q, q * 1.5, IC);
    k.rect(Math.round(x - 1), Math.round(y - 2), 1, 2, WH);
  }

  /* ---------- プリン ---------- */
  const qx = 280;
  k.ell(qx, 243, 82, 19, GR);
  k.ell(qx, 239, 82, 19, WH);
  k.ell(qx + 2, 240, 66, 14, GR);
  k.ell(qx, 241, 66, 13.4, WH);
  k.ell(qx + 6, 240, 60, 12, CA);
  k.ell(qx - 22, 246, 14, 2.4, P2);
  const top = 164,
    base = 236,
    pw = (y: number): number => 38 + 15 * ((y - top) / (base - top)) ** 0.85;
  k.shade(qx - 60, top, qx + 60, base + 12, (x, y) => {
    const w = pw(Math.min(base, y)),
      u = (x - qx) / w;
    if (Math.abs(u) > 1 || y > base + 10 * Math.sqrt(1 - u * u)) return -1;
    /* 上から垂れるカラメル */
    const drip = 11 + 6 * Math.sin(u * 5 + 0.6) + 5 * Math.sin(u * 11 + 2) + 10 * Math.sqrt(1 - u * u);
    if (y - top < drip) return CA;
    if (u > -0.74 && u < -0.6 && y > top + 30 && y < base - 8) return WH;
    return u > 0.42 ? P2 : P1;
  });
  k.ell(qx, top, 38, 10, CA);
  k.ell(qx - 8, top - 2, 24, 4.6, P2);
  k.ell(qx - 5, top - 1, 25, 4.8, CA);
  /* 絞ったクリーム */
  for (let i = 0; i < 4; i++) {
    const y = top - 5 - i * 7.5,
      w = 20 - i * 4.6;
    k.ell(qx, y, w, 6.6, (x) => (x - qx + (y % 7) > w * 0.28 ? C2 : C1));
    for (let j = -2; j < 3; j++)
      k.line(qx + j * w * 0.36 - 3, y + 4, qx + j * w * 0.36 + 3, y - 4, 1.2, j > 0 ? P1 : WH);
  }
  cherry(qx + 1, top - 38, 10.5, 12);
  /* 匙 */
  k.line(196, 246, 236, 270, 4, GR);
  k.line(196, 245, 236, 269, 2, WH);
  k.ell(190, 243, 12, 6.4, GR);
  k.ell(189, 242, 10, 4.6, WH);
  k.ell(191, 243, 8.4, 3.6, GR);
  return k.rgba();
}
