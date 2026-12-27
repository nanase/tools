/** 画面: 地図・音楽・写真の窓が重なるデスクトップ。ぼかしを使わず 16 色で描く */
import { xorshift32 } from '@lib/num/rng';
import { text, textW } from './font';
import { Ink, type Pt } from './ink';

export const SCREEN_W = 384;
export const SCREEN_H = 256;
const W = SCREEN_W,
  H = SCREEN_H;
const [NV, K1, K2, PE, M1, M2, WH, G1, G2, G3, BL, RD, GN, YL, PK, WT] = Array.from({ length: 16 }, (_, i) => i);
const PAL = [
  [30, 35, 54, 255],
  [66, 96, 176, 255],
  [122, 146, 212, 255],
  [248, 182, 146, 255],
  [104, 92, 160, 255],
  [62, 62, 116, 255],
  [255, 255, 255, 255],
  [241, 243, 247, 255],
  [208, 214, 224, 255],
  [130, 138, 156, 255],
  [48, 122, 234, 255],
  [236, 90, 82, 255],
  [84, 180, 112, 255],
  [250, 202, 84, 255],
  [198, 230, 180, 255],
  [150, 208, 242, 255],
] as const;

export function screen(): Uint8ClampedArray {
  const k = new Ink(W, H, PAL),
    r = xorshift32(3);
  /** 角の丸い面 */
  const round = (x: number, y: number, w: number, h: number, q: number, c: number): void =>
    k.shade(x, y, x + w, y + h, (a, b) => {
      const dx = Math.max(x + q - a, a - (x + w - q), 0),
        dy = Math.max(y + q - b, b - (y + h - q), 0);
      return Math.hypot(dx, dy) <= q ? c : -1;
    });

  /* 壁紙: 夕方の山なみ */
  k.shade(0, 0, W, H, (x, y) => {
    const ridge = (f: number, a: number, b: number, o: number): number =>
      b - a * Math.abs(Math.sin(x / f + o)) - a * 0.4 * Math.abs(Math.sin(x / (f * 0.37) + o * 2));
    if (y > ridge(58, 22, 262, 0.7)) return NV;
    if (y > ridge(74, 42, 214, 2.1)) return M2;
    if (y > ridge(92, 52, 194, 0.2)) return M1;
    return y > 134 + 5 * Math.sin(x / 30) ? PE : y > 78 + 7 * Math.sin(x / 40 + 1) ? K2 : K1;
  });

  /* 上のメニュー */
  k.rect(0, 0, W, 12, NV);
  for (const [a, b] of [
    [6, 3],
    [10, 3],
    [6, 7],
    [10, 7],
  ])
    k.rect(a, b, 3, 3, WH);
  let mx = 20;
  for (const s of ['MAPS', 'FILE', 'EDIT', 'VIEW', 'WINDOW', 'HELP']) {
    text(k, mx, 4, s, s === 'MAPS' ? WH : G2);
    mx += textW(s) + 9;
  }
  text(k, 358, 4, '18:24', WH);
  k.rect(336, 4, 12, 6, G2);
  k.rect(337, 5, 10, 4, NV);
  k.rect(338, 6, 7, 2, GN);
  k.rect(348, 6, 1, 2, G2);
  for (let i = 0; i < 4; i++) k.rect(320 + i * 3, 8 - i, 2, 2 + i, G2);

  /** 窓。影・見出し・3 つの丸を描く */
  const win = (x: number, y: number, w: number, h: number, title: string, dark = false): void => {
    round(x + 3, y + 4, w + 1, h + 1, 5, NV);
    round(x, y, w, h, 4, G3);
    round(x + 1, y + 1, w - 2, h - 2, 3, dark ? NV : WH);
    if (!dark) {
      round(x + 1, y + 1, w - 2, 14, 3, G1);
      k.rect(x + 1, y + 8, w - 2, 5, G1);
      k.rect(x + 1, y + 13, w - 2, 2, WH);
      k.rect(x + 1, y + 13, w - 2, 1, G2);
    }
    [RD, YL, GN].forEach((c, i) => {
      k.ell(x + 8.5 + i * 8, y + 7.5, 2.6, 2.6, c);
    });
    text(k, x + Math.round((w - textW(title)) / 2), y + 5, title, dark ? G2 : G3);
  };

  /* ---------- 地図 ---------- */
  const X = 12,
    Y = 22,
    MW = 214,
    MH = 184;
  win(X, Y, MW, MH, 'MAPS');
  const ax = X + 1,
    ay = Y + 14,
    aw = MW - 2,
    ah = MH - 16,
    inMap = (f: (x: number, y: number, n: number) => number) => (x: number, y: number, n: number) =>
      x > ax && x < ax + aw && y > ay && y < ay + ah ? f(x, y, n) : -1;
  k.rect(ax, ay, aw, ah, G1);
  /* 街区の建物: 道の格子に沿って傾ける。高さの分だけ右下に陰を付ける */
  const co = Math.cos(-0.2),
    si = Math.sin(-0.2),
    T = (u: number, v: number): Pt => [ax + 96 + u * co - v * si, ay + 84 + u * si + v * co];
  const quad = (u: number, v: number, w: number, h: number, c: number): void =>
    k.poly(
      [T(u, v), T(u + w, v), T(u + w, v + h), T(u, v + h)],
      inMap(() => c),
    );
  for (let i = -5; i < 6; i++)
    for (let j = -4; j < 5; j++) {
      const u = i * 30 + 3,
        v = j * 26 + 3;
      if (r() < 0.12) continue;
      const cut = r() < 0.55;
      for (const [a, b, w, h] of cut
        ? [
            [2, 2, 9, 8],
            [13, 2, 9, 16],
            [2, 12, 9, 6],
          ]
        : [
            [2, 2, 20, 6],
            [2, 10, 8, 8],
            [12, 10, 10, 8],
          ]) {
        quad(u + a + 1.4, v + b + 1.6, w, h, G3);
        quad(u + a, v + b, w, h, G2);
      }
    }
  /* 公園と川 */
  quad(33, -49, 54, 46, PK);
  k.ell(
    ...T(60, -28),
    12,
    7,
    inMap(() => WT),
  );
  for (const [u, v] of [
    [38, -44],
    [46, -42],
    [39, -34],
    [78, -44],
    [82, -36],
    [80, -12],
    [70, -8],
    [40, -12],
    [48, -8],
    [38, -22],
  ]) {
    const [a, b] = T(u, v);
    k.ell(
      a + 1,
      b + 1,
      3.4,
      3.2,
      inMap(() => G3),
    );
    k.ell(
      a,
      b,
      3.2,
      3.2,
      inMap(() => GN),
    );
  }
  k.shade(ax, ay, ax + aw, ay + ah, (x, y) => {
    const c = ax + 34 + 0.42 * (y - ay) - 16 * Math.sin((y - ay) / 34),
      d = Math.abs(x - c);
    return d < 11 ? ((y + x * 0.5) % 17 < 1 && d < 7 && Math.sin(x) > -0.2 ? WH : WT) : d < 13 ? G3 : d < 16 ? PK : -1;
  });
  /* 道 */
  for (let j = -4; j < 6; j++) quad(-170, j * 26 - 1.6, 340, 3.2, WH);
  for (let i = -5; i < 7; i++) quad(i * 30 - 1.6, -150, 3.2, 300, WH);
  quad(-170, 24, 340, 7.6, G3);
  quad(-170, 25, 340, 5.6, YL);
  quad(88, -150, 7.6, 300, G3);
  quad(89, -150, 5.6, 300, YL);
  /* 経路とマーク */
  const path = [T(-82, 28), T(-0.5, 28), T(-0.5, -52), T(92, -52)];
  for (const [t, c] of [
    [6, WH],
    [3.6, BL],
  ] as const)
    path.slice(1).forEach(([x, y], i) => {
      k.line(...path[i], x, y, t, c);
      k.ell(x, y, t / 2, t / 2, c);
    });
  k.ell(...path[0], 5.5, 5.5, WH);
  k.ell(...path[0], 4, 4, BL);
  const [ex, ey] = path[3];
  k.ell(ex + 3, ey + 1, 6, 2, G3);
  k.poly(
    [
      [ex - 6, ey - 13],
      [ex + 6, ey - 13],
      [ex, ey + 1],
    ],
    RD,
  );
  k.ell(ex, ey - 15, 7, 7, RD);
  k.ell(ex, ey - 15, 2.8, 2.8, WH);
  /* 検索と所要時間 */
  round(ax + 6, ay + 6, 92, 14, 4, G3);
  round(ax + 7, ay + 7, 90, 12, 3, WH);
  k.ell(ax + 14.5, ay + 12.5, 3, 3, G3);
  k.ell(ax + 14.5, ay + 12.5, 1.9, 1.9, WH);
  k.line(ax + 16.5, ay + 14.5, ax + 19, ay + 17, 1.4, G3);
  text(k, ax + 23, ay + 10, 'CENTRAL STATION', NV);
  round(ax + 6, ay + ah - 36, 82, 30, 4, G3);
  round(ax + 7, ay + ah - 35, 80, 28, 3, WH);
  text(k, ax + 13, ay + ah - 29, '14', BL, 2);
  text(k, ax + 31, ay + ah - 24, 'MIN', BL);
  text(k, ax + 13, ay + ah - 15, '3.2 KM', G3);
  round(ax + 54, ay + ah - 29, 28, 15, 3, BL);
  text(k, ax + 63, ay + ah - 24, 'GO', WH);

  /* ---------- 音楽 ---------- */
  const mX = 240,
    mY = 20,
    mW = 132,
    mH = 92;
  win(mX, mY, mW, mH, 'MUSIC', true);
  const qx = mX + 8,
    qy = mY + 18;
  k.shade(qx, qy, qx + 44, qy + 44, (x, y) => {
    const u = x - qx,
      v = y - qy,
      d = Math.hypot(u - 22, v - 24);
    if (d < 15 && (v < 24 || Math.floor(v) % 5 > 1)) return v < 18 ? YL : v < 27 ? PE : RD;
    return v > 35
      ? M2
      : v > 30 + 3 * Math.sin(u / 4)
        ? M1
        : (Math.floor(u) * 7 + Math.floor(v) * 31 + Math.floor(u) * Math.floor(v) * 3) % 53 === 0
          ? WH
          : K1;
  });
  text(k, qx + 51, qy + 3, 'EVENING LAKE', WH);
  text(k, qx + 51, qy + 13, 'NORTH WIND', G3);
  for (let i = 0; i < 23; i++) {
    const h = Math.round(4 + 7 * Math.abs(Math.sin(i * 1.3) * Math.cos(i * 0.4)) + 5 * r());
    k.rect(qx + 51 + i * 3, qy + 34 - (h >> 1), 2, h, i < 10 ? PE : G3);
  }
  k.rect(qx, qy + 51, 116, 2, G3);
  k.rect(qx, qy + 51, 50, 2, PE);
  k.ell(qx + 50, qy + 52, 3, 3, WH);
  const by = qy + 62;
  k.ell(mX + 66, by, 7, 7, WH);
  k.rect(mX + 63, by - 3, 2, 6, NV);
  k.rect(mX + 67, by - 3, 2, 6, NV);
  for (const s of [-1, 1]) {
    const c = mX + 66 + s * 20;
    k.poly(
      [
        [c - 3 * s, by - 4],
        [c + 3 * s, by],
        [c - 3 * s, by + 4],
      ],
      G2,
    );
    k.rect(c + (s > 0 ? 3 : -5), by - 4, 2, 8, G2);
  }
  text(k, qx, by - 2, '1:32', G3);
  text(k, qx + 101, by - 2, '3:45', G3);

  /* ---------- 写真 ---------- */
  const pX = 172,
    pY = 124,
    pW = 200,
    pH = 100;
  win(pX, pY, pW, pH, 'PHOTOS');
  k.rect(pX + 1, pY + 14, 48, pH - 17, G1);
  k.rect(pX + 2, pY + pH - 3, 47, 2, G1);
  k.rect(pX + 49, pY + 14, 1, pH - 15, G2);
  ['ALL', 'TRIPS', 'PEOPLE', 'PLACES', 'LIKES'].forEach((s, i) => {
    const y = pY + 20 + i * 14;
    if (i === 1) round(pX + 4, y - 3, 42, 12, 3, BL);
    round(pX + 8, y, 6, 6, 1, i === 1 ? WH : [G3, BL, YL, GN, RD][i]);
    text(k, pX + 18, y + 1, s, i === 1 ? WH : NV);
  });
  /** 小さな風景。色の組だけを変えて同じ形を使う */
  const thumb = (x: number, y: number, sky: number, sun: number, far: number, near: number, kind: number): void =>
    k.shade(x, y, x + 42, y + 32, (a, b) => {
      const u = a - x,
        v = b - y;
      if (Math.hypot(u - 30, v - 10) < 4.5) return sun;
      if (kind === 0)
        return v > 14 + Math.abs(u - 14) * 0.7 && v < 24
          ? v < 19 && Math.abs(u - 14) < 6
            ? WH
            : far
          : v > 21 + 2 * Math.sin(u / 5)
            ? near
            : sky;
      if (kind === 1)
        return v > 19
          ? (v + Math.floor(u / 6)) % 4 < 1
            ? WH
            : far
          : v > 17 && u > 24
            ? near
            : Math.abs(u - 12) < (v - 7) * 0.6 && v > 7
              ? WH
              : sky;
      const h = [12, 20, 9, 16, 22, 13, 18][Math.floor(u / 6)];
      if (v > 32 - h) return u % 6 > 1.5 && u % 6 < 4.5 && v % 4 < 2 && v < 29 ? sun : u % 6 < 1 ? near : far;
      return sky;
    });
  const SET = [
    [WT, YL, K1, GN, 0],
    [PE, YL, K2, M1, 1],
    [K1, YL, M2, NV, 2],
    [K2, WH, M1, M2, 0],
    [WT, YL, BL, GN, 1],
    [PE, RD, M1, M2, 2],
  ] as const;
  SET.forEach((s, i) => {
    const x = pX + 56 + (i % 3) * 47,
      y = pY + 20 + Math.floor(i / 3) * 38;
    if (i === 1) k.rect(x - 2, y - 2, 46, 36, BL);
    thumb(x, y, s[0], s[1], s[2], s[3], s[4]);
  });
  k.ell(pX + 56 + 47 + 36, pY + 20 + 26, 4.5, 4.5, BL);
  k.line(pX + 137, pY + 46, pX + 138.6, pY + 48, 1.3, WH);
  k.line(pX + 138.6, pY + 48, pX + 141.4, pY + 44, 1.3, WH);

  /* ---------- 下に並ぶアイコン ---------- */
  round(96, 229, 192, 24, 7, G3);
  round(97, 230, 190, 22, 6, G1);
  const C = [BL, GN, YL, RD, M1, WT, PE, NV];
  C.forEach((c, i) => {
    const x = 104 + i * 23,
      y = 233,
      m = x + 8,
      n = y + 8;
    round(x, y, 16, 16, 4, c);
    if (i === 0) {
      k.poly(
        [
          [m - 5, n + 1],
          [m + 5, n - 5],
          [m + 1, n + 5],
          [m - 1, n + 1],
        ],
        WH,
      );
    } else if (i === 1) {
      round(x + 3, y + 4, 10, 7, 2, WH);
      k.poly(
        [
          [m - 3, n + 2],
          [m + 1, n + 2],
          [m - 3, n + 5],
        ],
        WH,
      );
    } else if (i === 2) {
      k.rect(x + 4, y + 3, 9, 10, WH);
      for (let j = 0; j < 3; j++) k.rect(x + 5, y + 5 + j * 3, 7, 1, G3);
    } else if (i === 3) {
      k.rect(m - 1, n - 5, 2, 8, WH);
      k.rect(m - 1, n - 5, 5, 2, WH);
      k.ell(m - 2, n + 3, 2.6, 2.2, WH);
    } else if (i === 4) {
      k.poly(
        [
          [x + 2, y + 12],
          [x + 7, y + 5],
          [x + 10, y + 9],
          [x + 12, y + 7],
          [x + 14, y + 12],
        ],
        WH,
      );
      k.ell(x + 12, y + 4, 1.6, 1.6, YL);
    } else if (i === 5) {
      k.ell(m, n, 5, 5, WH);
      k.line(m, n, m, n - 4, 1.4, NV);
      k.line(m, n, m + 3, n + 1, 1.4, NV);
    } else if (i === 6) {
      k.ell(m, n, 5, 5, WH);
      k.ell(m, n, 2, 2, PE);
      for (let j = 0; j < 8; j++)
        k.rect(
          Math.round(m + 5.4 * Math.cos((j * Math.PI) / 4)) - 1,
          Math.round(n + 5.4 * Math.sin((j * Math.PI) / 4)) - 1,
          2,
          2,
          WH,
        );
    } else {
      k.line(x + 4, y + 5, x + 7, y + 8, 1.5, GN);
      k.line(x + 7, y + 8, x + 4, y + 11, 1.5, GN);
      k.rect(x + 8, y + 11, 4, 1, WH);
    }
    if (i < 5) k.rect(m - 1, 250, 2, 1, G3);
  });

  /* 矢印 */
  const cx = 318,
    cy = 186;
  k.poly(
    [
      [cx - 1, cy - 2],
      [cx + 10, cy + 8],
      [cx + 5, cy + 9],
      [cx + 8, cy + 14],
      [cx + 5, cy + 15.5],
      [cx + 2, cy + 10],
      [cx - 1, cy + 13],
    ],
    WH,
  );
  k.poly(
    [
      [cx, cy],
      [cx + 7, cy + 7],
      [cx + 3.4, cy + 7.8],
      [cx + 6.2, cy + 13],
      [cx + 5, cy + 13.6],
      [cx + 2.3, cy + 8.6],
      [cx, cy + 10.6],
    ],
    NV,
  );
  return k.rgba();
}
