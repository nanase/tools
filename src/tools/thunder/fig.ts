/**
 * 雷鳴のページの波形・N 波の量・スペクトルの図（canvas）と、断面とも共通に使う届く点の並び。断面は section.ts。
 * 波形と N 波の量は裏の canvas に一度だけ描き、鳴らしている間は、鳴らし終えた所を濃く、まだの所を淡く重ねる。
 * 再生の線は時間の操作（ページの th-trk）が描く。計算が届く前は、目盛りだけを描く
 */

import { dbToPower, powerDb } from '@lib/num/db';
import { cssVars } from '@lib/ui/theme';
import { type G, Layer, sizeCanvas } from './layer';
import type { Reply } from './worker';

/** 色（CSS の変数から読む） */
export interface Pal {
  screen: string;
  ink3: string;
  grid: string;
  grid2: string;
  ch1: string;
  ch2: string;
  accent: string;
  echo: string;
  mono: string;
}
export function palette(el: Element): Pal {
  const v = cssVars(el);
  return {
    screen: v('--screen'),
    ink3: v('--ink-3'),
    grid: v('--grid'),
    grid2: v('--grid-2'),
    ch1: v('--ch1'),
    ch2: v('--ch2'),
    accent: v('--accent'),
    echo: v('--th-echo'),
    mono: v('--mono'),
  };
}

export const fmtKm = (m: number): string =>
  m < 1000 ? (m / 1000).toFixed(2) : m < 10000 ? (m / 1000).toFixed(1) : (m / 1000).toFixed(0);

/** 放電路の点を、届く時刻の順に並べたもの（光らせている間に今届く所を探す）。経路ごとに作る */
export interface Pts {
  n: number;
  t: Float64Array;
  x: Float32Array;
  z: Float32Array;
  /** 止まった枝なら 1 */
  d: Uint8Array;
}
export function arrivalPts(r: Reply, vias: readonly number[]): Pts {
  const idx: number[] = [];
  for (let i = 0; i < r.ev.length; i++) if (vias.includes(r.ev[i])) idx.push(i);
  idx.sort((a, b) => r.et[a] - r.et[b]);
  const n = idx.length,
    t = new Float64Array(n),
    x = new Float32Array(n),
    z = new Float32Array(n),
    d = new Uint8Array(n);
  idx.forEach((i, k) => {
    t[k] = r.et[i];
    x[k] = r.exz[2 * i];
    z[k] = r.exz[2 * i + 1];
    d[k] = r.ed[i];
  });
  return { n, t, x, z, d };
}
/** 今届いている所とみなす幅 [s] */
export const NOW = 0.06;

/* ---------- 波形と N 波の量（時間の軸は光った時刻から） ---------- */

export interface Track {
  /** 計算が届く前は null で、目盛りだけを描く */
  r: Reply | null;
  pal: Pal;
  /** 横軸の右端 [s] */
  t1: number;
  /** 光ってから最初の音まで [s]（計算が届く前は見積もり） */
  first: number;
}
/** 音圧の波形と N 波の量の図の高さ [px]（style.css と合わせる） */
export const WAVE_H = 92,
  HIST_H = 74;
/** 時間の目盛りの高さ [px]（N 波の量の図の下。style.css の時間の線の下端と合わせる） */
const AXIS = 18;
const tx = (t: number, s: Track, w: number) => (t / s.t1) * w;

/** 光ってから最初の音までを灰で塗る */
function waitZone(g: G, s: Track, w: number, h: number): void {
  g.fillStyle = s.pal.grid;
  g.globalAlpha = 0.75;
  g.fillRect(0, 0, tx(s.first, s, w), h);
  g.globalAlpha = 1;
}
/** 絵 c を、鳴らし終えた所は濃く、まだの所は淡く描く（止まっているときは全部濃く） */
function played(g: G, c: HTMLCanvasElement, tau: number | null, s: Track, w: number, h: number): void {
  g.globalAlpha = tau == null ? 1 : 0.42;
  g.drawImage(c, 0, 0, w, h);
  g.globalAlpha = 1;
  if (tau == null) return;
  g.save();
  g.beginPath();
  g.rect(0, 0, tx(tau, s, w), h);
  g.clip();
  g.drawImage(c, 0, 0, w, h);
  g.restore();
}

/** 音圧の波形（下に N 波の量の図を続けるので、時間の目盛りはそちらに描く） */
const waveLayer = new Layer();
export function drawWave(cv: HTMLCanvasElement, s: Track, tau: number | null, key: string): void {
  const [g, w, h] = sizeCanvas(cv, WAVE_H),
    p = s.pal,
    r = s.r;
  waitZone(g, s, w, h);
  const c = waveLayer.get(key, w, h, (b) => {
    const mid = h / 2,
      amp = mid - 8;
    b.fillStyle = p.grid2;
    b.fillRect(0, mid - 0.5, w, 1);
    if (!r) return;
    /* 1 px ごとの山と谷を結んで塗る */
    const pk = r.ypk || 1,
      lo = new Float32Array(w),
      hi = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      const a = Math.floor(((x / w) * s.t1 - r.t0) * r.fs),
        e = Math.floor((((x + 1) / w) * s.t1 - r.t0) * r.fs);
      for (let i = Math.max(0, a); i < Math.min(r.y.length, e + 1); i++) {
        lo[x] = Math.min(lo[x], r.y[i] / pk);
        hi[x] = Math.max(hi[x], r.y[i] / pk);
      }
    }
    b.fillStyle = p.ch1;
    b.beginPath();
    for (let x = 0; x < w; x++) b.lineTo(x + 0.5, mid - hi[x] * amp - 0.4);
    for (let x = w - 1; x >= 0; x--) b.lineTo(x + 0.5, mid - lo[x] * amp + 0.4);
    b.closePath();
    b.fill();
  });
  played(g, c, tau, s, w, h);
}

/**
 * N 波の量（音圧の波形の下に置く）: 50 ms ごとの、届く N 波の山の高さの和。直接音と反射音を積む。
 * 下に時間の目盛り。名前と凡例はページの HTML にある
 */
const histLayer = new Layer();
export function drawHist(cv: HTMLCanvasElement, s: Track, tau: number | null, key: string): void {
  const [g, w, h] = sizeCanvas(cv, HIST_H),
    p = s.pal,
    r = s.r,
    hb = h - AXIS;
  waitZone(g, s, w, hb);
  const c = histLayer.get(key, w, hb, (b) => {
    if (!r) return;
    const H = r.hist,
      sum = Array.from(H[0], (a, k) => a + H[1][k] + H[2][k] + H[3][k]),
      mx = sum.reduce((a, q) => Math.max(a, q), 1e-30),
      /* 狭い幅では棒が名前と凡例の下まで来るので、その分だけ低くする */
      top = w < 560 ? 26 : 8,
      bw = Math.max(0.8, tx(r.dt, s, w) * 0.86);
    sum.forEach((q, k) => {
      const x = tx(r.h0 + k * r.dt, s, w),
        all = (q / mx) * (hb - top),
        d = (H[0][k] / mx) * (hb - top);
      b.fillStyle = p.ch2;
      b.fillRect(x, hb - d, bw, d);
      b.fillStyle = p.echo;
      b.fillRect(x, hb - all, bw, all - d);
    });
  });
  played(g, c, tau, s, w, hb);
  /* 時間の目盛り */
  g.fillStyle = p.grid2;
  g.fillRect(0, hb, w, 1);
  g.font = `10.5px ${p.mono}`;
  g.fillStyle = p.ink3;
  const stp = s.t1 > 60 ? 10 : s.t1 > 24 ? 5 : s.t1 > 10 ? 2 : 1;
  for (let t = 0; t <= s.t1; t += stp) {
    const x = tx(t, s, w);
    g.fillRect(x, hb, 1, 4);
    if (x < w - 34) g.fillText(`${t}`, x + 4, h - 4);
  }
  g.fillText('s', w - 12, h - 4);
}

/* ---------- スペクトル ---------- */

/** 横軸の範囲 [Hz]（対数） */
const F0 = 5,
  F1 = 2000;
/** スペクトル（r が null なら目盛りだけ） */
export function drawSpectrum(cv: HTMLCanvasElement, h: number, r: Reply | null, pal: Pal, peakHz: number): void {
  const [g, w] = sizeCanvas(cv, h),
    L = 30,
    B = 16,
    fx = (f: number) => L + (Math.log(f / F0) / Math.log(F1 / F0)) * (w - L - 6),
    top = 6,
    span = 60,
    hh = h - B - top;
  g.fillStyle = pal.screen;
  g.fillRect(0, 0, w, h);
  let mx = r ? Number.NEGATIVE_INFINITY : 0;
  for (let k = 1; r && k < r.sf.length && r.sf[k] <= F1; k++) if (r.sf[k] >= F0) mx = Math.max(mx, r.sdb[k]);
  const fy = (db: number) => top + (Math.min(0, Math.max(-span, db - mx)) / -span) * hh;
  /* 目盛り */
  g.strokeStyle = pal.grid;
  g.lineWidth = 1;
  g.font = `10px ${pal.mono}`;
  g.fillStyle = pal.ink3;
  for (const f of [10, 20, 50, 100, 200, 500, 1000, 2000]) {
    const x = Math.round(fx(f)) + 0.5;
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x, top + hh);
    g.stroke();
    g.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, x - 6, h - 4);
  }
  for (let d = 0; d <= span; d += 20) {
    const y = Math.round(fy(mx - d)) + 0.5;
    g.beginPath();
    g.moveTo(L, y);
    g.lineTo(w - 6, y);
    g.stroke();
    g.fillText(d ? `−${d}` : '0', 2, y + 4);
  }
  if (!r) return;
  /* 帯ごとに平らにならす（1/12 オクターブの平均） */
  g.strokeStyle = pal.ch1;
  g.lineWidth = 1.6;
  g.beginPath();
  let first = true;
  for (let f = F0; f <= F1; f *= 2 ** (1 / 24)) {
    const a = f * 2 ** (-1 / 24),
      b = f * 2 ** (1 / 24);
    let s = 0,
      c = 0;
    for (let k = 1; k < r.sf.length; k++) {
      if (r.sf[k] < a) continue;
      if (r.sf[k] > b) break;
      s += dbToPower(r.sdb[k]);
      c++;
    }
    if (!c) continue;
    const x = fx(f),
      y = fy(powerDb(s / c));
    if (first) g.moveTo(x, y);
    else g.lineTo(x, y);
    first = false;
  }
  g.stroke();
  if (peakHz > 0) {
    const x = fx(peakHz);
    g.fillStyle = pal.accent;
    g.fillRect(x - 0.75, top, 1.5, hh);
  }
}

/** スペクトルのいちばん高い所 [Hz]（1/6 オクターブでならす） */
export function spectrumPeak(r: Reply): number {
  let best = 0,
    bf = 0;
  for (let f = 8; f <= 1000; f *= 2 ** (1 / 24)) {
    const a = f * 2 ** (-1 / 12),
      b = f * 2 ** (1 / 12);
    let s = 0,
      c = 0;
    for (let k = 1; k < r.sf.length; k++) {
      if (r.sf[k] < a) continue;
      if (r.sf[k] > b) break;
      s += dbToPower(r.sdb[k]);
      c++;
    }
    if (c && s / c > best) {
      best = s / c;
      bf = f;
    }
  }
  return bf;
}
