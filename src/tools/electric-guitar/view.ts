/**
 * エレキギターのページの描画: 段を通った音の波形とスペクトル、機材の特性、指板（canvas）。
 * 波形は最初の段（ピックアップ）が負から正へ変わる点で切り出し、どの段も同じ時刻を並べる
 */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { ampDb, ampDbPlus } from '@lib/num/db';
import { parkMiller } from '@lib/num/rng';
import { cssVars } from '@lib/ui/theme';
import { smag, TAU, zmag } from './filters';
import { paintFret } from './fret-art';
import { COMP_RATIO, compThr, driveCurve, driveGain, modHz, revT60, WAH_Q, wahHz } from './fx';
import type { Any } from './params';
import type { Snap } from './proc';
import { AMPS, CABS, cabFilters, pickupPoly, type StageId, toneStackPoly } from './rig';

/* ---------- 色と文字 ---------- */
export interface Colors {
  ch1: string;
  ch2: string;
  ink3: string;
  screen: string;
  grid: string;
  grid2: string;
  sink: string;
}
let C: Colors = {
  ch1: '#f2c230',
  ch2: '#52c4dd',
  ink3: '#838c93',
  screen: '#08090a',
  grid: '#1c2428',
  grid2: '#3b474e',
  sink: '#aab3b8',
};
export function readColors(): void {
  const v = cssVars();
  C = {
    ch1: v('--ch1', C.ch1),
    ch2: v('--ch2', C.ch2),
    ink3: v('--ink-3', C.ink3),
    screen: v('--screen', C.screen),
    grid: v('--grid', C.grid),
    grid2: v('--grid-2', C.grid2),
    sink: v('--screen-ink', C.sink),
  };
}
const SANS = 'system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP","Yu Gothic UI",Meiryo,sans-serif',
  MONO = '"Fira Mono",ui-monospace,Consolas,monospace';
type G = CanvasRenderingContext2D;
function txt(
  g: G,
  s: string,
  x: number,
  y: number,
  col: string,
  px = 13,
  al: CanvasTextAlign = 'center',
  w = 500,
  mono = true,
): void {
  g.font = `${w} ${px}px ${mono ? MONO : SANS}`;
  g.fillStyle = col;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.fillText(s, x, y);
}
/** canvas の大きさを表示の大きさにそろえて消す */
function fitCanvas(cv: HTMLCanvasElement): [G, number, number] {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = fitContext(cv, w, h, pixelRatio(Infinity)) as G;
  g.clearRect(0, 0, w, h);
  g.fillStyle = C.screen;
  g.fillRect(0, 0, w, h);
  return [g, w, h];
}
const fmtHz = (f: number): string =>
  f >= 1000 ? `${Number((f / 1000).toFixed(f >= 10000 ? 0 : 1))}k` : `${Math.round(f)}`;

/* ---------- 波形 ---------- */
/** 切り出しの先頭: 最初の段が負から正へ変わる点のうち、傾きの大きいもの */
function trig(pu: Float32Array, W: number): number {
  const n = pu.length;
  let best = n - W - 1,
    m = 0;
  for (let i = n - W - 1; i > Math.max(1, n - W - 900); i--)
    if (pu[i - 1] < 0 && pu[i] >= 0 && pu[i] - pu[i - 1] > m) {
      m = pu[i] - pu[i - 1];
      best = i;
    }
  return best;
}
/** 段 k を通った音の波形。fs はサンプリング周波数 */
export function drawWave(cv: HTMLCanvasElement, sn: Snap | null, k: StageId, fs: number, mini = false): void {
  const [g, w, h] = fitCanvas(cv);
  g.strokeStyle = C.grid;
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 1; i < 8; i++) {
    const x = Math.round((i * w) / 8) + 0.5;
    g.moveTo(x, 0);
    g.lineTo(x, h);
  }
  g.moveTo(0, Math.round(h / 2) + 0.5);
  g.lineTo(w, Math.round(h / 2) + 0.5);
  g.stroke();
  const a = sn?.taps[k],
    pu = sn?.taps.pu;
  if (!a || !pu) return;
  const W = Math.round(fs * (mini ? 0.03 : 0.04)),
    i0 = trig(pu, W);
  let pk = 1e-6;
  for (let i = i0; i < i0 + W; i++) pk = Math.max(pk, Math.abs(a[i]));
  const sc = (h * 0.42) / Math.max(pk, k === 'pu' ? 0.05 : 0.02);
  g.strokeStyle = C.ch1;
  g.lineWidth = mini ? 1.4 : 2;
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i < W; i++) {
    const x = (i / (W - 1)) * w,
      y = h / 2 - a[i0 + i] * sc;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.stroke();
  /* 一覧の小さな波形には数値を出さない（狭く、値がすぐ変わるため） */
  if (!mini) {
    txt(g, `ピーク ${pk.toFixed(2)}${k === 'pu' ? ' V' : ''}`, 10, 14, C.sink, 13, 'left');
    txt(g, `${Math.round((W / fs) * 1000)} ms`, w - 10, h - 12, C.sink, 13, 'right');
  }
}

/* ---------- スペクトル ---------- */
const FFTN = 2048,
  WIN = Float32Array.from({ length: FFTN }, (_, i) => 0.5 - 0.5 * Math.cos((TAU * i) / (FFTN - 1)));
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -TAU / len,
      wr = Math.cos(a),
      wi = Math.sin(a),
      hf = len / 2;
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let j = 0; j < hf; j++) {
        const p = i + j,
          q = p + hf,
          vr = re[q] * cr - im[q] * ci,
          vi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - vr;
        im[q] = im[p] - vi;
        re[p] += vr;
        im[p] += vi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
const FX0 = 50,
  FX1 = 12000;
const lx = (f: number, w: number, x0 = 0) => x0 + (Math.log(f / FX0) / Math.log(FX1 / FX0)) * (w - x0);
function freqAxis(g: G, w: number, y1: number, x0 = 0): void {
  g.strokeStyle = C.grid;
  g.lineWidth = 1;
  g.beginPath();
  for (const f of [100, 200, 500, 1000, 2000, 5000, 10000]) {
    const x = Math.round(lx(f, w, x0)) + 0.5;
    g.moveTo(x, 0);
    g.lineTo(x, y1);
  }
  g.stroke();
  for (const f of [100, 1000, 10000]) txt(g, `${fmtHz(f)}Hz`, lx(f, w, x0), y1 + 10, C.sink, 12);
}
/** 段 k を通った音のスペクトル（mem に前の値を残し、ゆっくり下げる） */
export function drawSpec(cv: HTMLCanvasElement, sn: Snap | null, k: StageId, fs: number, mem: Float32Array): void {
  const [g, w, h] = fitCanvas(cv),
    y1 = h - 20;
  freqAxis(g, w, y1);
  const a = sn?.taps[k];
  if (!a) return;
  const re = new Float32Array(FFTN),
    im = new Float32Array(FFTN);
  for (let i = 0; i < FFTN; i++) re[i] = a[a.length - FFTN + i] * WIN[i];
  fft(re, im);
  for (let i = 1; i < FFTN / 2; i++) {
    const d = ampDbPlus(Math.hypot(re[i], im[i]) / (FFTN / 4), 1e-9);
    mem[i] = Math.max(d, mem[i] * 0.85 + d * 0.15 - 0.5);
  }
  const yy = (d: number) => Math.min(y1, Math.max(0, (-d / 90) * y1)),
    pts: [number, number][] = [];
  for (let i = 2; i < FFTN / 2; i++) {
    const f = (i * fs) / FFTN;
    if (f >= FX0 && f <= FX1) pts.push([lx(f, w), yy(mem[i])]);
  }
  g.fillStyle = C.ch1;
  g.globalAlpha = 0.25;
  g.beginPath();
  g.moveTo(lx(FX0, w), y1);
  for (const [x, y] of pts) g.lineTo(x, y);
  g.lineTo(lx(FX1, w), y1);
  g.closePath();
  g.fill();
  g.globalAlpha = 1;
  g.strokeStyle = C.ch1;
  g.lineWidth = 1.5;
  g.beginPath();
  pts.forEach(([x, y], i) => {
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
  g.stroke();
  for (const d of [-30, -60]) txt(g, `${d} dB`, 6, yy(d), C.sink, 12, 'left');
}

/* ---------- 機材の特性 ---------- */
type Vals = Record<string, number | string>;
type Char =
  | { kind: 'resp'; f: (f: number) => number; lo: number; hi: number; label: string; peak?: boolean }
  | { kind: 'curve'; f: (x: number) => number; x0: number; x1: number; dc: boolean; label: string }
  | { kind: 'lfo' | 'taps' | 'decay'; label: string };
const n = (v: Vals, k: string): number => Number(v[k]);
function charOf(a: Any, v: Vals, fs: number): Char {
  if (a === 'pu') {
    const p = pickupPoly(v.coil as 'single' | 'hum', n(v, 'cable'), n(v, 'tone'));
    return { kind: 'resp', f: (f) => smag(p, f), lo: -24, hi: 12, label: 'ピックアップの電気的な応答', peak: true };
  }
  if (a === 'comp') {
    const T = compThr(n(v, 'sus'));
    return {
      kind: 'curve',
      f: (x) => (x < T ? x : T + (x - T) / COMP_RATIO),
      x0: -60,
      x1: 0,
      dc: false,
      label: `入力 → 出力 [dB] · しきい値 ${Math.round(T)} dB`,
    };
  }
  if (a === 'wah') {
    const fc = wahHz(v.mode === 'manual' ? n(v, 'pedal') : 0.5);
    return {
      kind: 'resp',
      f: (f) => {
        const s = f / fc;
        return Math.hypot(0.3, (0.9 * s) / WAH_Q) / Math.hypot(1 - s * s, s / WAH_Q);
      },
      lo: -24,
      hi: 18,
      label: `ワウの応答 · ピーク ${fmtHz(fc)}Hz${v.mode === 'manual' ? '' : '（弾く強さで動く）'}`,
    };
  }
  if (a === 'od' || a === 'ds' || a === 'fuzz')
    return {
      kind: 'curve',
      f: (x) => driveCurve(a, n(v, 'gain'), x),
      x0: -0.3,
      x1: 0.3,
      dc: true,
      label: `入力 → 出力 [V] · 増幅 ×${Math.round(driveGain(a, n(v, 'gain')))}`,
    };
  if (a === 'chorus' || a === 'phaser' || a === 'flanger' || a === 'trem')
    return { kind: 'lfo', label: `揺れ · ${modHz(n(v, 'rate')).toFixed(2)} Hz` };
  if (a === 'amp') {
    const p = toneStackPoly(n(v, 'treble'), n(v, 'mid'), n(v, 'bass'));
    return {
      kind: 'resp',
      f: (f) => smag(p, f),
      lo: -36,
      hi: 6,
      label: `トーンの応答 · 増幅段 ${AMPS[v.type as keyof typeof AMPS].stages}`,
    };
  }
  if (a === 'cab') {
    if (v.type === 'off') return { kind: 'resp', f: () => 1, lo: -36, hi: 12, label: 'スピーカなし' };
    const t = v.type as keyof typeof CABS,
      fl = cabFilters(t, v.mic as 'center' | 'edge', fs),
      g0: number = CABS[t].g;
    return {
      kind: 'resp',
      f: (f) => fl.reduce((s: number, q) => s * zmag(q, f, fs), g0),
      lo: -36,
      hi: 12,
      label: 'スピーカとマイクの応答',
    };
  }
  if (a === 'dly') return { kind: 'taps', label: `繰り返す音 · ${Math.round(n(v, 'time') * 1000)} ms ごと` };
  return { kind: 'decay', label: `残響の減衰 · ${a === 'spring' ? 'スプリング' : 'ルーム'}` };
}
/** 種類 a・設定 v の機材の特性の図。off ならスルーとして薄く描く */
export function drawChar(cv: HTMLCanvasElement, a: Any, v: Vals, fs: number, off = false, mini = false): void {
  const [g, w, h] = fitCanvas(cv),
    D = charOf(a, v, fs),
    top = mini ? 4 : 24,
    y1 = h - (mini ? 4 : 22),
    x0 = mini ? 3 : 8;
  g.globalAlpha = off ? 0.35 : 1;
  const line = (pts: [number, number][], lw: number) => {
    g.strokeStyle = C.ch2;
    g.lineWidth = lw;
    g.lineJoin = 'round';
    g.beginPath();
    pts.forEach(([x, y], i) => {
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.stroke();
  };
  const lw = mini ? 1.6 : 2;
  if (D.kind === 'resp') {
    if (!mini) freqAxis(g, w, y1, x0);
    const yy = (db: number) => top + ((D.hi - Math.max(D.lo, Math.min(D.hi, db))) / (D.hi - D.lo)) * (y1 - top);
    g.strokeStyle = C.grid2;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0, Math.round(yy(0)) + 0.5);
    g.lineTo(w, Math.round(yy(0)) + 0.5);
    g.stroke();
    const pts: [number, number][] = [];
    let pk: [number, number] = [0, -1e9];
    for (let i = 0; i <= 160; i++) {
      const f = FX0 * (FX1 / FX0) ** (i / 160),
        db = ampDb(D.f(f));
      pts.push([lx(f, w, x0), yy(db)]);
      if (db > pk[1]) pk = [f, db];
    }
    line(pts, lw);
    if (!mini) {
      txt(g, '0 dB', x0 + 2, yy(0) - 9, C.sink, 12, 'left');
      if (D.peak) {
        const x = lx(pk[0], w, x0);
        g.fillStyle = C.ch2;
        g.beginPath();
        g.arc(x, yy(pk[1]), 4, 0, TAU);
        g.fill();
        txt(g, `共振 ${fmtHz(pk[0])}Hz`, Math.min(w - 56, x), yy(pk[1]) - 15, C.ch2, 15, 'center', 700);
      }
    }
  } else if (D.kind === 'curve') {
    const X = (x: number) => x0 + ((x - D.x0) / (D.x1 - D.x0)) * (w - x0 - 4),
      ym = D.dc ? Math.max(Math.abs(D.f(D.x0)), Math.abs(D.f(D.x1))) * 1.15 : 0,
      Y = D.dc
        ? (y: number) => (top + y1) / 2 - (y / ym) * ((y1 - top) / 2)
        : (y: number) => top + ((D.x1 - y) / (D.x1 - D.x0)) * (y1 - top);
    g.strokeStyle = C.grid2;
    g.lineWidth = 1;
    g.beginPath();
    if (D.dc) {
      g.moveTo(X(0), top);
      g.lineTo(X(0), y1);
      g.moveTo(x0, Y(0));
      g.lineTo(w, Y(0));
    } else {
      g.moveTo(X(D.x0), Y(D.x0));
      g.lineTo(X(D.x1), Y(D.x1));
    }
    g.stroke();
    const pts: [number, number][] = [];
    for (let i = 0; i <= 200; i++) {
      const x = D.x0 + ((D.x1 - D.x0) * i) / 200;
      pts.push([X(x), Y(D.f(x))]);
    }
    line(pts, lw);
    if (!mini) txt(g, '入力', w - 8, y1 + 10, C.sink, 12, 'right', 500, false);
  } else if (D.kind === 'lfo') {
    const fr = modHz(n(v, 'rate')),
      dp = n(v, 'depth'),
      pts: [number, number][] = [];
    for (let i = 0; i <= 200; i++) {
      const l = Math.sin(TAU * fr * ((2 * i) / 200)),
        y = a === 'trem' ? 1 - 0.9 * dp * (0.5 + 0.5 * l) : 0.5 + 0.5 * l * (0.3 + 0.7 * dp);
      pts.push([x0 + (i / 200) * (w - x0 - 4), y1 - y * (y1 - top)]);
    }
    line(pts, lw);
    if (!mini) txt(g, '2 秒', w - 8, y1 + 10, C.sink, 12, 'right', 500, false);
  } else if (D.kind === 'taps') {
    const T = 2.4;
    g.lineWidth = mini ? 2 : 3;
    for (let k = 0; k < 40; k++) {
      const t = k * n(v, 'time');
      if (t > T) break;
      const amp = k === 0 ? 1 : n(v, 'mix') * n(v, 'fb') ** (k - 1),
        x = x0 + (t / T) * (w - x0 - 6);
      g.strokeStyle = k ? C.ch2 : C.sink;
      g.beginPath();
      g.moveTo(x, y1);
      g.lineTo(x, y1 - amp * (y1 - top));
      g.stroke();
    }
    if (!mini) txt(g, `${T} 秒`, w - 8, y1 + 10, C.sink, 12, 'right', 500, false);
  } else {
    const T60 = revT60(a === 'spring' ? 'spring' : 'room', n(v, 'decay')),
      T = 4,
      yc = (top + y1) / 2;
    const rnd = parkMiller(7);
    g.strokeStyle = C.ch2;
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 400; i++) {
      const t = (T * i) / 400,
        amp = 10 ** ((-3 * t) / T60) * (a === 'spring' ? 0.6 + 0.4 * Math.abs(Math.sin(t * 9)) : 1),
        x = x0 + (i / 400) * (w - x0 - 4);
      g.moveTo(x, yc - amp * rnd() * (y1 - top) * 0.5);
      g.lineTo(x, yc + amp * rnd() * (y1 - top) * 0.5);
    }
    g.stroke();
    if (!mini) txt(g, `残響時間 ${T60.toFixed(1)} 秒`, w - 8, top - 10, C.sink, 12, 'right', 500, false);
  }
  g.globalAlpha = 1;
  if (!mini) {
    txt(g, D.label, x0 + 2, 12, C.sink, 12, 'left', 500, false);
    if (off) txt(g, 'スルー', w / 2, h / 2, C.ink3, 15, 'center', 700, false);
  }
}

/* ---------- 指板 ---------- */
const SHOW_FRETS = 15;
export interface FretGeom {
  x0: number;
  y0: number;
  y1: number;
  fx: (n: number) => number;
  sy: (si: number) => number;
  mute: number;
}
function fretGeom(w: number, h: number): FretGeom {
  const x0 = 38,
    x1 = w - 36,
    y0 = 15,
    y1 = h - 27,
    L = (x1 - x0) / (1 - 2 ** (-SHOW_FRETS / 12));
  return { x0, y0, y1, fx: (n) => x0 + L * (1 - 2 ** (-n / 12)), sy: (si) => y0 + ((y1 - y0) * si) / 5, mute: w - 26 };
}
/** 弦ごとのならした振れ（0〜1） */
const glow = new Float64Array(6);
/** 弾いた所の輪 */
export interface Flash {
  si: number;
  fr: number;
  at: number;
}
/** 指板の左下の移調の表記。狭いときは短くする */
function keyLabel(key: number, wide: boolean): string {
  if (!key) return '';
  const k = key > 0 ? `+${key}` : `−${-key}`,
    how = key > 0 ? `カポ ${key}` : key === -1 ? '半音下げ' : '全音下げ';
  return wide ? `移調 ${k} · ${how}` : how;
}
/** 指板。key はフレーズの移調 [半音] */
export function drawFret(cv: HTMLCanvasElement, sn: Snap | null, flash: Flash[], now: number, key = 0): void {
  for (let si = 0; si < 6; si++) {
    const raw = Math.min(1, (sn?.str[si]?.amp ?? 0) / 1.2e-3);
    /* 振れは毎コマ変わるので、上がりは速く下がりはゆっくりならす */
    glow[si] += (raw - glow[si]) * (raw > glow[si] ? 0.6 : 0.12);
  }
  const label = { s: keyLabel(key, true), short: keyLabel(key, false), ink: C.sink, key: C.ch1 };
  paintFret(cv, fretGeom(cv.clientWidth, cv.clientHeight), sn, glow, flash, now, label, SHOW_FRETS);
}
/** 指板のクリックした位置: 弦とフレット。右端の四角は弦を止める */
export function fretHit(cv: HTMLCanvasElement, cx: number, cy: number): { si: number; fr: number; mute: boolean } {
  const r = cv.getBoundingClientRect(),
    x = cx - r.left,
    y = cy - r.top,
    F = fretGeom(r.width, r.height),
    si = Math.max(0, Math.min(5, Math.round(((y - F.y0) / (F.y1 - F.y0)) * 5)));
  if (x > F.mute - 4) return { si, fr: 0, mute: true };
  let fr = 0;
  for (let n = 1; n <= SHOW_FRETS; n++) if (x > F.fx(n - 1) && x <= F.fx(n)) fr = n;
  return { si, fr, mute: false };
}
