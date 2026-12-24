/** 走査線 1 本の信号と、取り出した同期・明るさ・色を、画面と同じ横軸で描く */
import { ACT, ACT_END, BURST, BURST_END, SPL } from './ntsc';
import { type Line, RW } from './receiver';

/* 図は配色の設定に関わらず暗い。site.css の --vf-* と同じ色 */
/** 図の背景 */
export const BACK = '#08090a';
export const INK = '#e6e8e4';
export const SUB = '#aab3b8';
export const SYN = '#52c4dd';
export const LUM = '#f2c230';
export const CHR = '#ee8fd4';
const GRID = '#26313b';

type G = CanvasRenderingContext2D;
/** 図の形。広い画面と中くらいの画面では拡大と色を右に並べ、狭い画面では波形の下に置く（style.css の --tv-m） */
export type Mode = 'wide' | 'mid' | 'small';
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Row {
  y: number;
  h: number;
}
/** 波形の段。上から映像信号・同期・明るさ・色・走査線 */
export interface Rows {
  sig: Row;
  syn: Row;
  lum: Row;
  col: Row;
  out: Row;
}

/** 色の 2 成分を、見やすい明るさ L の色にする */
export function hueOf(u: number, v: number, L = 0.55): string {
  const c = (x: number): number => Math.round(255 * Math.max(0, Math.min(1, x)));
  return `rgb(${c(L + 1.14 * v)},${c(L - 0.395 * u - 0.581 * v)},${c(L + 2.032 * u)})`;
}

/** 絵のある範囲（位相） */
const A0 = ACT / SPL;
const A1 = ACT_END / SPL;

/** x0 から幅 w に 1 本ぶんを描く。位相 upto より先は、まだ描いていない所として薄くする */
export function drawPlots(g: G, l: Line, x0: number, w: number, rows: Rows, upto: number): void {
  const n = Math.round(w);
  const lim = Math.round(upto * n);
  const at = (i: number): number => Math.min(RW - 1, Math.floor((i / n) * RW));
  const dim = (i: number): number => (i <= lim ? 1 : 0.34);
  const inSync = (k: number): number => l.sync[Math.max(0, Math.min(l.n - 1, Math.floor((k / RW - l.p0) / l.inc) + 2))];
  const base = (y: number): void => {
    g.strokeStyle = GRID;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0, Math.round(y) + 0.5);
    g.lineTo(x0 + w, Math.round(y) + 0.5);
    g.stroke();
  };
  const line = (v: Float32Array, Y: (v: number) => number, a: number, b: number): void => {
    g.strokeStyle = LUM;
    g.lineWidth = 1.8;
    g.lineJoin = 'round';
    const i0 = Math.round(a * n);
    const i1 = Math.round(b * n);
    for (const [p, q, alpha] of [
      [i0, Math.min(lim, i1), 1],
      [Math.max(lim, i0), i1, 0.34],
    ]) {
      g.globalAlpha = alpha;
      g.beginPath();
      for (let i = p; i < q; i++) g.lineTo(x0 + i, Y(v[at(i)]));
      g.stroke();
    }
    g.globalAlpha = 1;
  };

  /* 映像信号。色の細かい波は幅で塗り、上に明るさの線を重ねる */
  {
    const { y, h } = rows.sig;
    const Y = (v: number): number => y + h - ((Math.max(-0.5, Math.min(1.25, v)) + 0.5) / 1.75) * h;
    base(Y(0));
    base(Y(1));
    for (let i = 0; i < n; i++) {
      const a = at(i);
      const b = Math.max(at(i + 1), a + 1);
      const p = a / RW;
      const act = p > A0 && p < A1;
      const color = act || (p >= BURST / SPL && p < BURST_END / SPL);
      const more = color ? 2 : 1;
      let lo = 9;
      let hi = -9;
      for (let k = Math.max(0, a - more); k < Math.min(RW, b + more); k++) {
        lo = Math.min(lo, l.sig[k]);
        hi = Math.max(hi, l.sig[k]);
      }
      g.globalAlpha = dim(i) * (act ? 0.62 : 1);
      g.fillStyle = color ? CHR : inSync(a) ? SYN : SUB;
      g.fillRect(x0 + i, Y(hi) - 0.8, 1, Math.max(1.8, Y(lo) - Y(hi) + 1.8));
    }
    g.globalAlpha = 1;
    line(l.y, Y, A0, A1);
  }
  /* 切り出した同期 */
  {
    const { y, h } = rows.syn;
    g.strokeStyle = SYN;
    g.lineWidth = 1.8;
    for (const [p, q, alpha] of [
      [0, lim, 1],
      [lim, n, 0.34],
    ]) {
      g.globalAlpha = alpha;
      g.beginPath();
      for (let i = p; i <= q && i < n; i++) g.lineTo(x0 + i, inSync(at(i)) ? y + h - 1 : y + 1);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  {
    const { y, h } = rows.lum;
    base(y + h);
    line(l.y, (v) => y + h - Math.max(0, Math.min(1.05, v)) * h, 0, 1);
  }
  /* 色。濃さを幅で、色合いを色で表す */
  {
    const { y, h } = rows.col;
    for (let i = 0; i < n; i++) {
      const u = l.u[at(i)];
      const v = l.v[at(i)];
      const r = Math.min(h / 2, Math.hypot(u, v) * h * 1.05);
      g.globalAlpha = dim(i);
      g.fillStyle = r < 1 ? '#6b757e' : hueOf(u * 1.15, v * 1.15);
      g.fillRect(x0 + i, y + h / 2 - Math.max(0.7, r), 1, 2 * Math.max(0.7, r));
    }
  }
  /* 画面に出る色 */
  {
    const { y, h } = rows.out;
    const [i0, i1] = [Math.floor(A0 * n), Math.ceil(A1 * n)];
    for (let i = i0; i < i1; i++) {
      const o = at(i) * 4;
      g.globalAlpha = dim(i);
      g.fillStyle = `rgb(${l.rgb[o]},${l.rgb[o + 1]},${l.rgb[o + 2]})`;
      g.fillRect(x0 + i, y, 1, h);
    }
    g.globalAlpha = 1;
    g.strokeStyle = '#3b4650';
    g.lineWidth = 1;
    g.strokeRect(x0 + i0 - 0.5, y - 0.5, i1 - i0 + 1, h + 1);
  }
}

/** 円に添える説明。白黒の走査線では、その理由 */
function reason(l: Line, short: boolean): string[] {
  if (!l.mono)
    return short ? ['向き: 色合い 長さ: 濃さ'] : ['矢印の向き: 色合い', '矢印の長さ: 色の濃さ', '灰色: カラーバースト'];
  const why = l.lost ? 'カラーバーストを読めず' : '色の濃さが 0 % のため';
  return short ? [`${why}白黒`] : [why, 'この走査線は白黒'];
}

/** 光点の色の円。向きが色合い、長さが濃さで、灰色の矢印は基準の波（バースト） */
export function drawWheel(g: G, r: Rect, mode: Mode, l: Line, q: number, title: string, sans: string): void {
  const side = mode === 'wide';
  const mid = mode === 'mid';
  const R = side ? r.h / 2 - 8 : mid ? Math.min(80, r.w / 2 - 12, (r.h - 78) / 2) : 62;
  const cx = side ? r.x + R + 12 : r.x + r.w / 2;
  const cy = r.y + (side ? r.h / 2 : R + 10);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * 2 * Math.PI;
    g.strokeStyle = hueOf(0.3 * Math.cos(a), 0.3 * Math.sin(a), 0.5);
    g.lineWidth = 7;
    g.beginPath();
    g.arc(cx, cy, R, -a - 0.05, -a + 0.05);
    g.stroke();
  }
  g.strokeStyle = '#2b3640';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(cx - R + 5, cy);
  g.lineTo(cx + R - 5, cy);
  g.moveTo(cx, cy - R + 5);
  g.lineTo(cx, cy + R - 5);
  g.stroke();
  const arrow = (a: number, m: number, color: string, lw: number): void => {
    const [c, s] = [Math.cos(a), -Math.sin(a)];
    const [x, y] = [cx + c * m, cy + s * m];
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(x, y);
    g.stroke();
    if (m <= 6) return;
    g.beginPath();
    g.moveTo(x + c * 7, y + s * 7);
    g.lineTo(x + s * 5, y - c * 5);
    g.lineTo(x - s * 5, y + c * 5);
    g.fill();
  };
  arrow(Math.PI, R * 0.42, SUB, 1.6);
  const [u, v] = [l.u[q], l.v[q]];
  if (!l.mono) arrow(Math.atan2(v, u), Math.max(2, Math.min(1, Math.hypot(u, v) / 0.5) * (R - 14)), INK, 3);
  g.fillStyle = INK;
  g.beginPath();
  g.arc(cx, cy, 3, 0, 7);
  g.fill();
  g.textBaseline = 'alphabetic';
  g.fillStyle = SUB;
  if (mode === 'small') {
    g.textAlign = 'center';
    g.font = `500 11px ${sans}`;
    g.fillText(reason(l, true)[0], cx, r.y + r.h - 1);
    return;
  }
  const x = side ? cx + R + 20 : r.x;
  const y = side ? cy - 15 : cy + R + 28;
  g.textAlign = 'left';
  g.font = `500 12px ${sans}`;
  for (const [i, t] of reason(l, false).entries()) g.fillText(t, x, y + i * 21);
  g.fillStyle = INK;
  g.font = `600 13px ${sans}`;
  g.fillText(title, x, side ? cy - 40 : r.y - 10);
}
