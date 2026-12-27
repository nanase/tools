/** I2C のページの図（canvas）: バスの図・波形・解読のバー。色はサイトとページの変数から読む */

import { hex } from '@lib/bus/format';
import { timeAtX, zoomWin as zoomWindow } from '@lib/bus/wave';
import { parseRgb } from '@lib/gfx/color';
import { surface } from '@lib/gfx/wave-canvas';
import { cssVars } from '@lib/ui/theme';
import { type Frame, type Role, roleOf, type Sim } from './bus';
import { busView } from './bus-view';
import { drawScene } from './scene';

const COL = {
  ch1: '',
  ch2: '',
  ink: '',
  ink3: '',
  screen: '',
  grid: '',
  grid2: '',
  sink: '',
  warn: '',
  surface: '',
  m: '',
  s: '',
  m2: '',
  onm: '',
  ons: '',
  mono: 'monospace',
  sans: 'sans-serif',
  dark: true,
};
export function readCols(root: Element): void {
  const v = cssVars(root);
  Object.assign(COL, {
    ch1: v('--ch1'),
    ch2: v('--ch2'),
    ink: v('--ink'),
    ink3: v('--ink-3'),
    screen: v('--screen'),
    grid: v('--grid'),
    grid2: v('--grid-2'),
    sink: v('--screen-ink'),
    warn: v('--warn'),
    surface: v('--surface'),
    m: v('--bus-m'),
    s: v('--bus-s'),
    m2: v('--i2-m2'),
    onm: v('--bus-on-m'),
    ons: v('--bus-on-s'),
    mono: v('--mono') || 'monospace',
    sans: v('--sans') || 'sans-serif',
    dark: parseRgb(v('--screen') || '#000')[0] < 128,
  });
}
const font = (g: CanvasRenderingContext2D, px: number, w = 500, mono = false) => {
  g.font = `${w} ${px}px ${mono ? COL.mono : COL.sans}`;
};
export const roleColor = (r: Role | 'x'): string =>
  r === 'm' ? COL.m : r === 'm2' ? COL.m2 : r === 's' ? COL.s : r === 'x' ? COL.warn : COL.sink;

/* ---------- 波形 ---------- */
interface Row {
  k: 'scl' | 'sda';
  y: number;
  h: number;
}
interface WaveOpt {
  rows: Row[];
  /** 今の位置。これより後は薄く描く */
  pt: number;
  /** VIH・VIL の点線 */
  thr?: boolean;
  /** 線を下げている機器の色のバー */
  who?: boolean;
  /** 1 クロックごとの縦線 */
  grid?: boolean;
  /** ビットの値の行の y */
  bits?: number;
  /** 解読のバー */
  band?: { y: number; h: number };
  /** 拡大している範囲の輪郭線 */
  win?: { tA: number; tB: number };
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const LEFT = 44;

function wave(g: CanvasRenderingContext2D, s: Sim, box: Box, tA: number, tB: number, o: WaveOpt): void {
  const X = (t: number) => box.x + ((t - tA) / (tB - tA)) * box.w,
    vdd = s.c.vdd;
  if (o.grid && (tB - tA) / s.T < 40) {
    g.strokeStyle = COL.grid;
    g.lineWidth = 1;
    g.beginPath();
    for (let k = Math.ceil(tA / s.T); k * s.T < tB; k++) {
      const x = Math.round(X(k * s.T)) + 0.5;
      g.moveTo(x, box.y);
      g.lineTo(x, box.y + box.h);
    }
    g.stroke();
  }
  const xp = Math.max(box.x, Math.min(box.x + box.w, X(o.pt)));
  for (const row of o.rows) {
    const arr = row.k === 'scl' ? s.vScl : s.vSda,
      drv = row.k === 'scl' ? s.dScl : s.dSda,
      col = row.k === 'scl' ? COL.ch1 : COL.ch2;
    const Y = (v: number) => row.y + row.h - (v / vdd) * row.h;
    if (o.thr) {
      g.setLineDash([3, 4]);
      g.strokeStyle = COL.grid2;
      g.lineWidth = 1;
      g.beginPath();
      for (const v of [s.E.vih, s.E.vil]) {
        const y = Math.round(Y(v)) + 0.5;
        g.moveTo(box.x, y);
        g.lineTo(box.x + box.w, y);
      }
      g.stroke();
      g.setLineDash([]);
      font(g, 12);
      g.fillStyle = COL.sink;
      g.textAlign = 'right';
      g.textBaseline = 'bottom';
      g.fillText('VIH', box.x + box.w - 2, Y(s.E.vih) - 1);
      g.textBaseline = 'top';
      g.fillText('VIL', box.x + box.w - 2, Y(s.E.vil) + 1);
    }
    font(g, 13, 700, true);
    g.fillStyle = col;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(row.k.toUpperCase(), 4, row.y + row.h / 2);
    const at = (i: number) => (i < 0 ? vdd : i >= s.len ? arr[s.len - 1] : arr[i]);
    const path = () => {
      g.beginPath();
      const i0 = Math.floor(tA / s.dt),
        i1 = Math.ceil(tB / s.dt),
        spp = (i1 - i0) / box.w;
      if (spp > 1.5) {
        /* 1 画素に何点も入るときは、その画素の最小と最大を結ぶ */
        for (let px = 0; px <= box.w; px++) {
          const a = i0 + Math.floor(px * spp),
            b = Math.max(a + 1, i0 + Math.floor((px + 1) * spp));
          let lo = Infinity,
            hi = -Infinity;
          for (let i = a; i < b; i++) {
            const v = at(i);
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
          const x = box.x + px;
          if (px === 0) g.moveTo(x, Y(at(a)));
          g.lineTo(x, Y(hi));
          g.lineTo(x, Y(lo));
        }
      } else
        for (let i = i0; i <= i1; i++) {
          const x = X(i * s.dt),
            y = Y(at(i));
          if (i === i0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
    };
    g.strokeStyle = col;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    for (const [x0, x1, a] of [
      [box.x, xp, 1],
      [xp, box.x + box.w, 0.22],
    ] as const) {
      if (x1 <= x0) continue;
      g.save();
      g.globalAlpha = a;
      g.beginPath();
      g.rect(x0, row.y - 4, x1 - x0, row.h + 8);
      g.clip();
      path();
      g.stroke();
      g.restore();
    }
    if (o.who) {
      const yb = row.y + row.h + 4;
      for (let px = 0; px < box.w; px++) {
        const t = tA + ((px + 0.5) / box.w) * (tB - tA);
        if (t > o.pt) break;
        const i = Math.round(t / s.dt);
        if (i < 0 || i >= s.len) continue;
        const r = roleOf(drv[i]);
        if (!r) continue;
        g.fillStyle = roleColor(r);
        g.fillRect(box.x + px, yb, 1.2, 4);
      }
    }
  }
  if (o.bits !== undefined) drawBits(g, s, X, tA, tB, o.bits, o.pt);
  if (o.band) band(g, s, X, tA, tB, o.band, o.pt, box);
  if (o.win) {
    const a = Math.max(box.x, X(o.win.tA)),
      b = Math.min(box.x + box.w, X(o.win.tB));
    g.strokeStyle = COL.ink;
    g.lineWidth = 1.5;
    g.setLineDash([4, 3]);
    g.strokeRect(a + 0.5, box.y + 2.5, Math.max(2, b - a - 1), box.h - 5);
    g.setLineDash([]);
  }
  const x = Math.round(X(o.pt)) + 0.5;
  if (x >= box.x && x <= box.x + box.w) {
    g.strokeStyle = COL.ink;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, box.y);
    g.lineTo(x, box.y + box.h);
    g.stroke();
  }
}

function drawBits(
  g: CanvasRenderingContext2D,
  s: Sim,
  X: (t: number) => number,
  tA: number,
  tB: number,
  y: number,
  pt: number,
): void {
  font(g, 13, 700, true);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  s.frames.forEach((f, i) => {
    if (f.t1 < tA || f.t0 > tB) return;
    if (f.bits)
      for (const b of f.bits) {
        if (b.t < tA || b.t > tB || b.t > pt) continue;
        g.fillStyle = roleColor(f.role ?? 'm');
        g.fillText(String(b.v), X(b.t), y);
      }
    if ((f.k === 'A' || f.k === 'N') && s.frames[i - 1]?.bits) {
      const tb = (f.t0 + f.t1) / 2;
      if (tb > pt) return;
      g.fillStyle = f.k === 'N' ? COL.warn : roleColor(f.role ?? 's');
      g.fillText(f.k === 'A' ? '0' : '1', X(tb), y);
    }
  });
}

/** 解読のバー。終わっていない区切りは破線の輪郭だけ */
function band(
  g: CanvasRenderingContext2D,
  s: Sim,
  X: (t: number) => number,
  tA: number,
  tB: number,
  b: { y: number; h: number },
  pt: number,
  box: Box,
): void {
  for (const f of s.frames) {
    if (f.t1 < tA || f.t0 > tB || f.t0 > pt) continue;
    if (f.k === 'S' || f.k === 'Sr' || f.k === 'P') {
      const x = X(f.t0);
      if (x < box.x - 12 || x > box.x + box.w + 12) continue;
      g.fillStyle = COL.m;
      g.beginPath();
      g.arc(x, b.y + b.h / 2, b.h / 2 - 1, 0, 2 * Math.PI);
      g.fill();
      font(g, 13, 700);
      g.fillStyle = COL.onm;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(f.k, x, b.y + b.h / 2 + 0.5);
      continue;
    }
    const x0 = Math.max(box.x, X(f.t0)),
      x1 = Math.min(box.x + box.w, X(f.t1)),
      col = f.k === 'junk' || f.k === 'N' ? COL.warn : roleColor(f.role ?? 'm');
    if (pt < f.t1) {
      const xe = Math.min(x1, X(pt));
      if (xe - x0 > 3) {
        g.strokeStyle = col;
        g.lineWidth = 1.5;
        g.setLineDash([3, 3]);
        g.strokeRect(x0 + 1.5, b.y + 1, xe - x0 - 2, b.h - 2);
        g.setLineDash([]);
      }
      continue;
    }
    const w = x1 - x0 - 2;
    if (w < 3) continue;
    if (f.k === 'N') {
      g.strokeStyle = COL.warn;
      g.lineWidth = 2;
      g.strokeRect(x0 + 2, b.y + 1, w - 2, b.h - 2);
    } else {
      g.fillStyle = col;
      g.fillRect(x0 + 1, b.y, w, b.h);
    }
    font(g, 15, 700, f.k === 'addr' || f.k === 'data');
    const t = labels(f).find((x) => g.measureText(x).width < w - 6) ?? '';
    g.fillStyle = f.k === 'N' ? COL.warn : f.k === 'junk' ? COL.surface : f.role === 's' ? COL.ons : COL.onm;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.save();
    g.beginPath();
    g.rect(x0, b.y, x1 - x0, b.h);
    g.clip();
    g.fillText(t, (x0 + x1) / 2, b.y + b.h / 2 + 0.5);
    g.restore();
  }
}
/** 区切りのラベル（長い順。入る最初のものを使う） */
function labels(f: Frame): string[] {
  const v = f.v ?? 0;
  switch (f.k) {
    case 'addr':
      return [`${hex(v >> 1)} ${v & 1 ? '読み出し' : '書き込み'}`, `${hex(v >> 1)} ${v & 1 ? 'R' : 'W'}`, hex(v >> 1)];
    case 'data':
      return [hex(v)];
    case 'A':
      return ['ACK', 'A'];
    case 'N':
      return ['NACK', 'N'];
    default:
      return ['?'];
  }
}

/** 拡大の範囲。幅 95 px に 1 クロックを目安に 6〜14 クロック、今の位置は左から 55 % */
export const zoomWin = (s: Sim, pt: number, w: number): { tA: number; tB: number } =>
  zoomWindow(s.T, pt, w, { px: 95, min: 6, max: 14 });

/** 通信全体の波形と解読。拡大している範囲を破線で囲んで示す */
export function drawWhole(c: HTMLCanvasElement, s: Sim, pt: number, zoomW: number): void {
  const sf = surface(c);
  if (!sf) return;
  sf.g.clearRect(0, 0, sf.w, sf.h);
  /* 2 本の波形は低く描き、下に解読のバーを置く */
  const { g, w, h } = sf,
    rh = (h - 44) / 2;
  wave(g, s, { x: LEFT, y: 0, w: w - LEFT - 8, h }, 0, s.dur, {
    rows: [
      { k: 'scl', y: 6, h: rh - 8 },
      { k: 'sda', y: rh + 6, h: rh - 8 },
    ],
    pt,
    who: true,
    band: { y: h - 30, h: 24 },
    win: zoomWin(s, pt, zoomW),
  });
}
/** 全体の図で押した位置の時刻 */
export const wholeAt = (c: HTMLCanvasElement, s: Sim, clientX: number): number => timeAtX(c, s.dur, clientX, LEFT);

/** 今の位置の前後の拡大。VIH・VIL とビットの値つき */
export function drawZoom(c: HTMLCanvasElement, s: Sim, pt: number): void {
  const sf = surface(c);
  if (!sf) return;
  sf.g.clearRect(0, 0, sf.w, sf.h);
  const { g, w, h } = sf,
    { tA, tB } = zoomWin(s, pt, w),
    rh = (h - 76) / 2;
  wave(g, s, { x: LEFT, y: 0, w: w - LEFT - 8, h }, tA, tB, {
    rows: [
      { k: 'scl', y: 10, h: rh - 6 },
      { k: 'sda', y: 14 + rh, h: rh - 6 },
    ],
    pt,
    thr: true,
    who: true,
    grid: true,
    bits: h - 50,
    band: { y: h - 36, h: 26 },
  });
}

/* ---------- バスの図 ---------- */
/** 電源・プルアップ抵抗・2 本の線と、線にぶら下がる機器 */
export function drawBus(c: HTMLCanvasElement, s: Sim, pt: number): void {
  const sf = surface(c);
  if (sf) drawScene(sf.g, sf.w, sf.h, busView(s, pt), COL);
}
