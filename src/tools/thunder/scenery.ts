/**
 * 雷鳴のページの断面に描く景色（canvas）: 空・雲・雨・遠くの地形・聞き手の周りの家や木・落雷点の家・人。
 * 形は決まった乱数で作るので、描き直しても変わらない。「周囲の反響」「地形の反響」の設定で絵が変わる
 */

import { clamp } from '@lib/num/clamp';
import type { G } from './layer';

/** 景色だけの色。凡例と合わせる色は style.css の .th-dk にある */
const SKY = ['#0b121c', '#142131', '#2b3d54', '#43566e'],
  RIDGES = ['#223246', '#17222f'],
  SHADOW = '#0a1017',
  WINDOW = 'rgb(255 208 128 / .8)';

/** 格子点 (x, y) の決まった乱数 0〜1 */
function rnd(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** 格子点の乱数をなめらかにつないだ値 0〜1 */
function noise(x: number, y: number): number {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    k = y - j,
    u = f * f * (3 - 2 * f),
    v = k * k * (3 - 2 * k),
    a = rnd(i, j) * (1 - u) + rnd(i + 1, j) * u,
    b = rnd(i, j + 1) * (1 - u) + rnd(i + 1, j + 1) * u;
  return a * (1 - v) + b * v;
}
/** 細かさの違う noise を n 段重ねる */
function fbm(x: number, y: number, n: number): number {
  let s = 0,
    a = 0.5,
    m = 0;
  for (let k = 0; k < n; k++) {
    s += a * noise(x, y);
    m += a;
    a *= 0.5;
    x = x * 2.03 + 11;
    y = y * 2.03 + 7;
  }
  return s / m;
}

/** 雲の絵が雲の底より下へはみ出す高さ [px] */
const CLOUD_HANG = 46;
/** 雲の画素を CSS の何分の 1 の細かさで作るか */
const CLOUD_Q = 0.5;
/** 雲（lit なら、稲妻に中から照らされた所だけの明るい絵）を図の上端から雲の底 by [px] まで描く */
export function clouds(b: G, w: number, by: number, lit: boolean): void {
  const W = Math.max(1, Math.ceil(w * CLOUD_Q)),
    H = Math.ceil((by + CLOUD_HANG) * CLOUD_Q),
    cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d') as G,
    im = g.createImageData(W, H),
    d = im.data;
  for (let i = 0; i < W; i++) {
    const x = i / CLOUD_Q,
      edge = by + 6 + (fbm(x * 0.013 + 40, 3, 3) - 0.5) * 46;
    for (let j = 0; j < H; j++) {
      const y = j / CLOUD_Q,
        n = fbm(x * 0.011, y * 0.026, 5),
        a = clamp((edge + (n - 0.5) * 34 - y) / 20, 0, 1),
        m = clamp((n - 0.28) * 2.1, 0, 1),
        o = 4 * (j * W + i);
      if (lit) {
        d[o] = 214;
        d[o + 1] = 226;
        d[o + 2] = 255;
        d[o + 3] = 242 * a * m * m;
      } else {
        const l = ((0.3 + 0.7 * m) * (1 - (0.38 * y) / by)) ** 2;
        d[o] = 14 + 74 * l;
        d[o + 1] = 20 + 84 * l;
        d[o + 2] = 31 + 100 * l;
        d[o + 3] = 255 * a * a * (3 - 2 * a);
      }
    }
  }
  g.putImageData(im, 0, 0);
  b.drawImage(cv, 0, 0, w, by + CLOUD_HANG);
}

/** 空と、遠くで降る雨 */
export function sky(b: G, w: number, h: number, by: number, gy: number): void {
  const gr = b.createLinearGradient(0, by * 0.6, 0, gy);
  [0, 0.5, 0.86, 1].forEach((o, i) => {
    gr.addColorStop(o, SKY[i]);
  });
  b.fillStyle = gr;
  b.fillRect(0, 0, w, h);
  b.globalAlpha = 0.05;
  b.strokeStyle = '#b8cbe6';
  b.lineWidth = 1;
  for (let i = 0; i < w / 5; i++) {
    const x = rnd(i, 1) * w;
    if (noise(x * 0.006, 2) < 0.52) continue;
    const y = by + rnd(i, 2) * (gy - by) * 0.7,
      l = 30 + 50 * rnd(i, 3);
    b.beginPath();
    b.moveTo(x, y);
    b.lineTo(x - l * 0.13, y + l);
    b.stroke();
  }
  b.globalAlpha = 1;
}

/** 地形の設定ごとの、稜線の起伏と裾の高さ [px]、横の細かさ [1/px] */
const RIDGE: Record<string, readonly [amp: number, base: number, f: number]> = {
  plain: [7, 6, 0.09],
  hills: [24, 8, 0.0095],
  valley: [104, 34, 0.0085],
};
/** 遠くの地形（地形の反響の設定に合わせる）。奥と手前の 2 枚 */
export function ridges(b: G, terrain: string, w: number, h: number, gy: number): void {
  const r = RIDGE[terrain];
  if (!r) return;
  const [amp, base, f] = r,
    k = Math.min(1, h / 420),
    steep = terrain === 'valley';
  RIDGES.forEach((col, j) => {
    b.fillStyle = col;
    b.beginPath();
    b.moveTo(0, gy);
    for (let x = 0; x <= w + 2; x += 2) {
      const n = fbm(x * f * (1 + j * 0.5) + 9 + j * 31, 5.5, steep ? 5 : 3);
      b.lineTo(x, gy - (base + amp * (steep ? 1.5 * Math.abs(n - 0.28) : n)) * k * (1 - j * 0.42));
    }
    b.lineTo(w + 2, gy);
    b.fill();
  });
}

function tree(g: G, x: number, gy: number, h: number): void {
  g.fillStyle = SHADOW;
  g.fillRect(x - 0.8, gy - h * 0.4, 1.6, h * 0.4);
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9,
      cx = x + Math.cos(a) * h * 0.17,
      cy = gy - h * 0.62 + Math.sin(a) * h * 0.22;
    g.moveTo(cx + h * 0.2, cy);
    g.arc(cx, cy, h * 0.2, 0, 2 * Math.PI);
  }
  g.fill();
}
function cottage(g: G, x: number, gy: number, w: number, h: number, i: number): void {
  g.fillStyle = SHADOW;
  g.fillRect(x - w / 2, gy - h * 0.6, w, h * 0.6);
  g.beginPath();
  g.moveTo(x - w / 2 - 2, gy - h * 0.58);
  g.lineTo(x, gy - h);
  g.lineTo(x + w / 2 + 2, gy - h * 0.58);
  g.fill();
  g.fillStyle = WINDOW;
  if (i % 3 !== 1) g.fillRect(x - w * 0.28, gy - h * 0.4, 2.6, 2.8);
  if (i % 2) g.fillRect(x + w * 0.12, gy - h * 0.4, 2.6, 2.8);
}
function tower(g: G, x: number, gy: number, w: number, h: number, i: number): void {
  g.fillStyle = SHADOW;
  g.fillRect(x - w / 2, gy - h, w, h);
  g.fillStyle = WINDOW;
  for (let y = 5; y < h - 4; y += 5.5)
    for (let u = 3; u < w - 3; u += 4.5)
      if (rnd(i * 31 + u * 7, y * 13) < 0.3) g.fillRect(x - w / 2 + u, gy - h + y, 1.8, 2.4);
}
/** 聞き手から、周りの家や木までの横の距離 [px]（図の縮尺によらない絵） */
const AROUND = [-112, -86, -62, -40, -24, 24, 40, 64, 88, 114];
/** 聞き手の周りの木・家・建物の影（周囲の反響の設定に合わせる）。k は大きさの倍率 */
export function neighbors(g: G, env: string, lx: number, gy: number, k: number): void {
  AROUND.forEach((o, i) => {
    const x = lx + o * k,
      q = rnd(i, 77);
    if (env === 'wood') {
      tree(g, x, gy, (22 + 16 * q) * k);
      tree(g, x + 12 * k, gy, (29 - 12 * q) * k);
    } else if (env === 'town') {
      if (i % 3 === 1) tree(g, x, gy, (18 + 8 * q) * k);
      else cottage(g, x, gy, (17 + 5 * q) * k, (15 + 7 * q) * k, i);
    } else if (env === 'city') tower(g, x, gy, (15 + 8 * q) * k, (34 + 48 * q) * k, i);
  });
}

/** 落雷点の家（幅 28 px） */
export function house(g: G, x: number, gy: number): void {
  g.fillStyle = '#4a4038';
  g.fillRect(x - 10, gy - 13, 20, 13);
  g.fillStyle = '#8a5a46';
  g.beginPath();
  g.moveTo(x - 14, gy - 12);
  g.lineTo(x - 7, gy - 22);
  g.lineTo(x + 7, gy - 22);
  g.lineTo(x + 14, gy - 12);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffd896';
  g.fillRect(x - 6.5, gy - 9, 5, 4.5);
  g.fillStyle = '#2a231e';
  g.fillRect(x + 2.5, gy - 9, 4.5, 9);
}

/** 音を返す山。崖の足元が画面の (hx, gy)、頂の高さが top。dir は斜面の向き（右なら 1） */
export function cliff(g: G, hx: number, gy: number, top: number, dir: number): void {
  const w = cliffWidth(gy - top),
    gr = g.createLinearGradient(hx, 0, hx + dir * w, 0);
  gr.addColorStop(0, '#5d564f');
  gr.addColorStop(0.12, '#3b3a3b');
  gr.addColorStop(1, '#1d232b');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(hx, gy);
  g.lineTo(hx, top);
  for (let i = 1; i <= 24; i++) {
    const u = i / 24;
    g.lineTo(hx + dir * w * u, gy - (gy - top) * (1 - u) ** 1.25 * (0.9 + 0.2 * noise(i * 0.8, 3)));
  }
  g.closePath();
  g.fill();
}
/** 高さ h [px] の山の、崖から斜面の端までの幅 [px] */
export const cliffWidth = (h: number): number => Math.max(14, h * 1.7);

/** 人: 足が (x, gy)、高さ h [px] */
export function person(g: G, x: number, gy: number, h: number, col: string): void {
  const line = (w: number, ...ps: [number, number, number, number][]) => {
    g.lineWidth = w;
    g.beginPath();
    for (const [a, b, c, d] of ps) {
      g.moveTo(a, b);
      g.lineTo(c, d);
    }
    g.stroke();
  };
  g.save();
  g.translate(x, gy);
  g.scale(h / 30, h / 30);
  g.fillStyle = g.strokeStyle = col;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.arc(0, -26.4, 3.5, 0, 2 * Math.PI);
  g.fill();
  /* 胴 */
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(-3.4, -20.6);
  g.lineTo(3.4, -20.6);
  g.lineTo(2.6, -11);
  g.lineTo(-2.6, -11);
  g.closePath();
  g.fill();
  g.stroke();
  line(3.1, [-1.8, -11, -2.3, -1.5], [1.8, -11, 2.3, -1.5]);
  line(2.2, [-4.4, -20, -5.6, -12], [4.4, -20, 5.6, -12]);
  g.restore();
}
