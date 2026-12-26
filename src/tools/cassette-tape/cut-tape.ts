/**
 * テープとヘッドを切った図。手前の面が切り口で、上から透明なフィルム・磁性の層・ヘッド。
 * 横の長さは本当の比率で、厚さと奥行きは見やすい大きさに変えている
 */
import { mulberry32 } from '@lib/num/rng';
import { arrow } from './arrow';
import type { Spot } from './flaws';
import { FS, skew } from './head';
import { type Frame, pick, raised } from './look';
import { DIM, hue, pxPerUm, ruler, sampleAt, text } from './paint';

type G = CanvasRenderingContext2D;
/** 図の中の大きさと高さ [px]。奥の辺は、手前の辺から右へ slant・上へ deep ずれる */
interface Lay {
  w: number;
  h: number;
  per: number;
  deep: number;
  slant: number;
  film: number;
  coat: number;
  /** ヘッドの先の高さと、テープの下の面の高さ */
  tip: number;
  low: number;
  /** x の所のテープが、しわで浮く高さ */
  rise: (x: number) => number;
}
/** 奥行きの向き: slant ÷ deep */
const LEAN = 0.42,
  /** 縦の線を引く間隔 [px] */
  STEP = 2,
  /** 模様に使う、決まった並びの乱数 */
  ROLL = Array.from({ length: 128 }, mulberry32(5));

/** 磁性体の粉の細かな模様（1 度だけ作る） */
const GRAIN = 256;
let grain: HTMLCanvasElement | null = null;
function grains(): HTMLCanvasElement {
  if (grain) return grain;
  grain = document.createElement('canvas');
  grain.width = grain.height = GRAIN;
  const g = grain.getContext('2d'),
    r = mulberry32(3);
  for (let i = 0; g && i < 5200; i++) {
    const x = r() * GRAIN,
      y = r() * GRAIN;
    g.strokeStyle = r() > 0.5 ? 'rgba(255,225,200,.10)' : 'rgba(20,8,0,.16)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 5 + 4 * r(), y + (r() - 0.5) * 2);
    g.stroke();
  }
  return grain;
}

/** 芯の片側。先はゆるく丸く、下でつながる */
function pole(g: G, x: number, y: number, s: 1 | -1, hw: number, hh: number, gap: number): void {
  const a = x + (s * gap) / 2,
    at = (u: number, v: number): [number, number] => [x + s * hw * u, y + hh * v];
  g.beginPath();
  g.moveTo(a, y);
  g.lineTo(x + s * hw * 0.42, y + 1);
  g.bezierCurveTo(x + s * hw * 0.8, y + 3, ...at(1, 0.12), ...at(1, 0.36));
  for (const [u, v] of [
    [1, 1],
    [0, 1],
    [0, 0.72],
    [0.5, 0.72],
    [0.5, 0.42],
  ])
    g.lineTo(...at(u, v));
  g.lineTo(a + s * Math.min(8, hw * 0.05), y + hh * 0.13);
  g.lineTo(a, y + hh * 0.13);
  g.closePath();
  const c = g.createLinearGradient(x, 0, x + s * hw, 0);
  c.addColorStop(0, '#d5dade');
  c.addColorStop(0.25, '#a4adb4');
  c.addColorStop(0.62, '#c9cfd3');
  c.addColorStop(1, '#6d777f');
  g.fillStyle = c;
  g.fill();
  g.strokeStyle = 'rgba(20,26,30,.55)';
  g.lineWidth = 1;
  g.stroke();
}
/** 芯を通る磁気。すき間の左右をつなぐ道 */
const LOOP = [
  [0.2, 0.09],
  [0.74, 0.33],
  [0.74, 0.86],
] as const;
/** ヘッド。左右の芯・すき間・コイル。lit は今読んでいる磁気（−1〜1） */
function head(g: G, x: number, y: number, hw: number, hh: number, gap: number, lit: number): void {
  for (const s of [-1, 1] as const) pole(g, x, y, s, hw, hh, gap);
  /* すき間に詰めた、磁気を通さないガラス */
  g.fillStyle = '#0b0e11';
  g.fillRect(x - gap / 2, y, gap, hh * 0.13);
  if (Math.abs(lit) > 0.02) {
    g.globalAlpha = Math.min(1, Math.abs(lit) * 1.1);
    g.strokeStyle = lit > 0 ? '#ff7a4e' : '#5aa8ff';
    g.lineWidth = Math.max(3, hw * 0.045);
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x - gap / 2 - 2, y + 5);
    for (const [u, v] of LOOP) g.lineTo(x - hw * u, y + hh * v);
    for (const [u, v] of LOOP.toReversed()) g.lineTo(x + hw * u, y + hh * v);
    g.lineTo(x + gap / 2 + 2, y + 5);
    g.stroke();
    g.globalAlpha = 1;
  }
  const n = 9,
    p = (hw * 0.76) / n;
  for (let i = 0; i < n; i++) {
    const l = x + (i - n / 2) * p,
      c = g.createLinearGradient(l, 0, l + p, 0);
    c.addColorStop(0, '#6b3514');
    c.addColorStop(0.4, '#e8995a');
    c.addColorStop(1, '#7c3f1a');
    g.fillStyle = c;
    g.beginPath();
    g.roundRect(l + 0.6, y + hh * 0.66, p - 1.2, hh * 0.4, p * 0.4);
    g.fill();
  }
}
/** ヘッドに付いた汚れ。高さ up までテープを持ち上げる */
function dirt(g: G, x: number, y: number, hw: number, up: number): void {
  for (let i = 0; i < 46; i++) {
    const u = ROLL[i] * 2 - 1,
      r = up * (0.35 + 0.4 * ROLL[i + 46]);
    g.fillStyle = ['#6e4329', '#4f2f1c', '#835238'][i % 3];
    g.beginPath();
    g.ellipse(x + u * hw * 0.7, y - r * 0.8 * (1 - 0.4 * u * u), r * 1.7, r, 0, 0, 7);
    g.fill();
  }
}

/** 上の面。磁性の層の磁気が、透明なフィルムを通して見える */
function face(g: G, f: Frame, l: Lay): void {
  const y0 = l.low - l.coat - l.film;
  g.lineWidth = STEP + 0.8;
  for (let x = -l.slant; x <= l.w + STEP; x += STEP) {
    const b = l.rise(x),
      /* しわの斜面に、光の当たり方の差を付ける */
      light = 0.9 * (1 + (l.rise(x + 3) - b) * 0.09);
    g.strokeStyle = hue(pick(f, f.m, sampleAt(f, x + STEP / 2, l.w)) * f.mag, Math.max(0.55, Math.min(1.4, light)));
    g.beginPath();
    g.moveTo(x, y0 - b);
    g.lineTo(x + l.slant, y0 - b - l.deep);
    g.stroke();
  }
  g.save();
  g.beginPath();
  for (let x = -l.slant; x <= l.w; x += 6) g.lineTo(x, y0 - l.rise(x));
  for (let x = l.w; x >= -l.slant; x -= 6) g.lineTo(x + l.slant, y0 - l.deep - l.rise(x));
  g.closePath();
  g.clip();
  for (const s of f.drops) bare(g, f, l, s, y0);
  const pat = g.createPattern(grains(), 'repeat');
  if (pat) {
    pat.setTransform(new DOMMatrix([1, 0, -LEAN, 1, ((f.run * l.w) / f.span) % GRAIN, 0]));
    g.fillStyle = pat;
    g.fillRect(-l.slant, 0, l.w + l.slant * 2, l.h);
  }
  const sh = g.createLinearGradient(0, y0 - l.deep, 0, y0);
  sh.addColorStop(0, 'rgba(10,8,8,.42)');
  sh.addColorStop(0.55, 'rgba(255,240,225,.08)');
  sh.addColorStop(1, 'rgba(255,240,225,.02)');
  g.fillStyle = sh;
  g.fillRect(0, 0, l.w, l.h);
  g.restore();
}
/** 粉のはがれた所。向こうの明るいフィルムだけが見える */
function bare(g: G, f: Frame, l: Lay, s: Spot, y0: number): void {
  const cx = l.w / 2 + ((f.at - s.at * FS) * l.w) / f.span,
    cy = y0 - l.deep * (0.1 + 0.45 * s.y),
    rx = Math.max(5, (s.w * FS * l.w) / f.span),
    ry = l.deep * (0.3 + 0.12 * s.deep),
    n = 26,
    k = Math.floor(s.seed * 100);
  g.fillStyle = '#c9bfae';
  g.strokeStyle = 'rgba(40,20,10,.8)';
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2,
      r = 0.72 + 0.34 * ROLL[i + k];
    g.lineTo(cx + Math.cos(a) * rx * r + (y0 - cy) * LEAN, cy + Math.sin(a) * ry * r);
  }
  g.closePath();
  g.fill();
  g.stroke();
}
/** 手前の切り口。磁性の層・フィルム・磁気の向き */
function section(g: G, f: Frame, l: Lay): void {
  const { w, low, coat, film, rise } = l,
    gone = (x: number, k: number): boolean => {
      const t = sampleAt(f, x, w) / FS;
      return f.drops.some((d) => Math.abs(t - d.at) < d.w * k);
    };
  for (let x = 0; x <= w; x += STEP) {
    if (gone(x + STEP / 2, 0.78)) continue;
    g.fillStyle = hue(pick(f, f.m, sampleAt(f, x + STEP / 2, w)) * f.mag, 1.12);
    g.fillRect(x, low - coat - rise(x), STEP + 0.5, coat);
  }
  g.fillStyle = 'rgba(176,198,206,.5)';
  g.beginPath();
  for (let x = 0; x <= w; x += 3) g.lineTo(x, low - coat - film - rise(x));
  for (let x = w; x >= 0; x -= 3) g.lineTo(x, low - coat - rise(x));
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,.75)';
  g.lineWidth = 1.3;
  g.beginPath();
  for (let x = 0; x <= w; x += 3) g.lineTo(x, low - coat - film - rise(x));
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.92)';
  g.lineWidth = 1.7;
  const cell = 27,
    off = ((((f.run * w) / f.span) % cell) + cell) % cell;
  for (let x = off - cell; x < w + cell; x += cell) {
    if (gone(x, 0.85)) continue;
    const m = pick(f, f.m, sampleAt(f, x, w)) * f.mag;
    arrow(g, x, low - coat / 2 - rise(x), Math.sign(m) * Math.min(1, Math.abs(m)) ** 0.6 * cell * 0.86);
  }
}
/** ヘッドが読む線。奥行きがトラックの幅 */
function slit(g: G, f: Frame, l: Lay): void {
  const x = l.w / 2,
    half = Math.max(2, f.t.gap * l.per) / 2,
    tilt = skew(f.t.azi) * l.per,
    y = l.low - l.coat - l.film - l.rise(x);
  g.fillStyle = 'rgba(255,255,255,.34)';
  g.strokeStyle = 'rgba(255,255,255,.95)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(x - half, y);
  g.lineTo(x - half + tilt + l.slant, y - l.deep);
  g.lineTo(x + half + tilt + l.slant, y - l.deep);
  g.lineTo(x + half, y);
  g.closePath();
  g.fill();
  g.stroke();
  g.setLineDash([4, 4]);
  g.beginPath();
  /* 録ったときの角度 */
  if (f.id === 'azi') {
    g.moveTo(x + l.slant, y - l.deep);
    g.lineTo(x, y);
  }
  g.moveTo(x, y);
  g.lineTo(x, l.tip);
  g.stroke();
  g.setLineDash([]);
}

export function drawTape(g: G, f: Frame, w: number, h: number): void {
  const far = f.id === 'drop' || f.id === 'fold',
    deep = h * 0.32,
    /* 距離はそのままでは見えないので、広げて見せる */
    up = Math.min(h * 0.15, Math.max(0, f.t.space - 0.2) * h * 0.02),
    tip = h * (far ? 0.62 : 0.54),
    l: Lay = {
      w,
      h,
      per: pxPerUm(f, w),
      deep,
      slant: deep * LEAN,
      film: Math.max(17, h * 0.095),
      coat: Math.max(14, h * 0.062),
      tip,
      low: tip - up,
      rise: f.folds.length ? (x) => raised(f, sampleAt(f, x, w)) * h * 0.12 : () => 0,
    },
    hw = w * (far ? 0.156 : 0.26),
    hh = (h - tip) * 0.94;
  head(g, w / 2, tip, hw, hh, Math.max(3, f.t.gap * l.per), Math.max(-1, Math.min(1, pick(f, f.y, f.at) * f.zoom)));
  if (up > 1) dirt(g, w / 2, tip, hw, up);
  face(g, f, l);
  section(g, f, l);
  slit(g, f, l);
  text(g, 'ヘッド', w / 2 + hw + 10, Math.min(h - 14, tip + hh * 0.34));
  text(g, 'フィルム（透明）', 12, l.low - l.coat - l.film / 2, { size: 12 });
  text(g, '磁性体の層', 12, l.low + 13, { size: 12, color: DIM });
  if (f.id === 'azi') text(g, '点線は録ったときの角度', w - 14, h - 16, { size: 12, align: 'right' });
  ruler(g, l.per, w - 14, 14);
}
