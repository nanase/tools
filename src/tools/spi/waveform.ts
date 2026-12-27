/** SPI のページの波形の図: 通信全体の波形と解読のバー、再生位置の前後の拡大 */

import { hex } from '@lib/bus/format';
import { timeAtX, zoomWin as zoomWindow } from '@lib/bus/wave';
import { mix } from '@lib/gfx/color';
import { surface } from '@lib/gfx/wave-canvas';
import { type Change, type Level, type Sim, valAt } from './bus';
import { bad, COL, font, type G, lineCol } from './paint';

const ROWS = [
  ['cs', 'CS'],
  ['sck', 'SCK'],
  ['mosi', 'MOSI'],
  ['miso', 'MISO'],
] as const;
interface WaveOpt {
  pt: number;
  grid?: boolean;
  /** 読み取りの位置の点と値 */
  dots?: boolean;
  /** 解読のバー */
  band?: boolean;
  win?: { tA: number; tB: number };
}
const LEFT = 52,
  BAND = 34;
function wave(g: G, s: Sim, w: number, h: number, tA: number, tB: number, o: WaveOpt): void {
  const bx = LEFT,
    bw = w - LEFT - 8,
    X = (t: number) => bx + ((t - tA) / (tB - tA)) * bw,
    LC = lineCol();
  const top = 6,
    rh = (h - BAND - 8 - top) / ROWS.length;
  if (o.grid) {
    g.strokeStyle = COL.grid;
    g.lineWidth = 1;
    g.beginPath();
    for (const e of s.edges) {
      if (e.t < tA || e.t > tB) continue;
      const x = Math.round(X(e.t)) + 0.5;
      g.moveTo(x, top);
      g.lineTo(x, top + rh * ROWS.length);
    }
    g.stroke();
  }
  const dest = s.chain ? 0 : s.sel[0],
    listen = s.chain ? 1 : s.sel[0] + 1;
  ROWS.forEach(([k, name], i) => {
    const y0 = top + i * rh + 3,
      y1 = top + (i + 1) * rh - 5,
      arr: Change[] = k === 'cs' ? s.lines.cs[dest] : s.lines[k];
    font(g, 12, 700, true);
    g.fillStyle = LC[k];
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(name, 8, (y0 + y1) / 2);
    const Y = (v: Level) => (v === 1 ? y0 : v === 0 ? y1 : (y0 + y1) / 2);
    g.save();
    g.beginPath();
    g.rect(bx, 0, bw, h);
    g.clip();
    const pts: [number, Level][] = [[tA, valAt(arr, tA).v]];
    for (const e of arr) if (e.t > tA && e.t < tB) pts.push([e.t, e.v]);
    for (let j = 0; j < pts.length; j++) {
      const [t0, v] = pts[j],
        t1 = j + 1 < pts.length ? pts[j + 1][0] : tB,
        x0 = X(t0),
        x1 = X(t1);
      g.globalAlpha = t0 < o.pt ? 1 : 0.32;
      g.setLineDash(v === 'z' ? [3, 3] : []);
      g.strokeStyle = v === 'z' ? COL.ink3 : v === 'x' ? COL.warn : LC[k];
      if (v === 'x') {
        g.fillStyle = mix(COL.warn, COL.screen, 0.6);
        g.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(x0, j ? Y(pts[j - 1][1]) : Y(v));
      g.lineTo(x0, Y(v));
      g.lineTo(x1, Y(v));
      if (v === 'x') {
        g.moveTo(x0, y1);
        g.lineTo(x1, y1);
      }
      g.stroke();
      g.setLineDash([]);
    }
    g.globalAlpha = 1;
    /* 読み取りの位置: MOSI は宛先が、MISO はマスタが読む */
    if (o.dots && (k === 'mosi' || k === 'miso')) {
      for (const sm of s.samples) {
        if (k === 'miso' ? sm.i !== 0 : sm.i !== listen) continue;
        if (sm.t < tA || sm.t > tB) continue;
        const x = X(sm.t),
          past = sm.t <= o.pt;
        g.globalAlpha = past ? 1 : 0.3;
        g.fillStyle = bad(sm.b) ? COL.warn : COL.ink;
        g.beginPath();
        g.arc(x, Y(sm.b.v), 3.6, 0, 7);
        g.fill();
        if (past) {
          font(g, 13, 700, true);
          g.textAlign = 'left';
          g.textBaseline = 'middle';
          g.fillText(sm.b.why ? '?' : String(sm.b.v), x + 6, (y0 + y1) / 2);
        }
        g.globalAlpha = 1;
      }
    }
    g.restore();
  });
  /* 解読のバー: バイトごとに MOSI（上）と MISO（下） */
  if (o.band) {
    const hb = 15,
      yb0 = h - BAND - 2;
    s.edges
      .filter((e) => e.j % 16 === 0)
      .forEach((e, n) => {
        const xa = X(e.t - s.h * 0.3),
          xb = X(e.t + 15.3 * s.h),
          x0 = Math.max(bx, xa),
          x1 = Math.min(bx + bw, xb);
        if (x1 <= x0 + 2) return;
        const got = s.devs[0].got[n],
          ok = got === undefined || got === s.want.get(0)?.[n];
        g.globalAlpha = e.t < o.pt ? 1 : 0.35;
        const rows: [string, string, boolean][] = [
          [COL.m, `→ ${hex(s.c.data[n])}`, true],
          [COL.s, `← ${got === undefined ? '–' : hex(got)}`, ok],
        ];
        rows.forEach(([col, t, good], r) => {
          const y = yb0 + r * (hb + 2);
          g.strokeStyle = good ? col : COL.warn;
          g.lineWidth = 1.3;
          g.strokeRect(x0 + 0.5, y + 0.5, x1 - x0 - 1, hb - 1);
          font(g, 12, 700, true);
          g.fillStyle = good ? col : COL.warn;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          const tw = g.measureText(t).width;
          if (x1 - x0 > tw + 8)
            g.fillText(t, Math.max(x0 + tw / 2 + 4, Math.min(x1 - tw / 2 - 4, (xa + xb) / 2)), y + hb / 2 + 1);
        });
        g.globalAlpha = 1;
      });
  }
  if (o.win) {
    g.setLineDash([4, 3]);
    g.strokeStyle = COL.ink2;
    g.lineWidth = 1.2;
    const x0 = X(o.win.tA),
      x1 = X(o.win.tB);
    g.strokeRect(x0, 1, x1 - x0, h - 2);
    g.setLineDash([]);
  }
  const xp = X(o.pt);
  if (xp >= bx && xp <= bx + bw) {
    g.strokeStyle = COL.ink;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(xp, 0);
    g.lineTo(xp, h);
    g.stroke();
  }
}
/** 拡大の範囲。幅 110 px に 1 クロックを目安に 4〜9 クロック、今の位置は左から 55 % */
export const zoomWin = (s: Sim, pt: number, w: number): { tA: number; tB: number } =>
  zoomWindow(s.T, pt, w, { px: 110, min: 4, max: 9 });
/** 通信全体の波形と解読。拡大している範囲を破線で囲んで示す */
export function drawWhole(c: HTMLCanvasElement, s: Sim, pt: number, zoomW: number): void {
  const sf = surface(c);
  if (!sf) return;
  sf.g.clearRect(0, 0, sf.w, sf.h);
  wave(sf.g, s, sf.w, sf.h, 0, s.dur, { pt, band: true, win: zoomWin(s, pt, zoomW) });
}
/** 全体の図で押した位置の時刻 */
export const wholeAt = (c: HTMLCanvasElement, s: Sim, clientX: number): number => timeAtX(c, s.dur, clientX, LEFT);
/** 今の位置の前後の拡大。読み取りの位置と値つき */
export function drawZoom(c: HTMLCanvasElement, s: Sim, pt: number): void {
  const sf = surface(c);
  if (!sf) return;
  sf.g.clearRect(0, 0, sf.w, sf.h);
  const { tA, tB } = zoomWin(s, pt, sf.w);
  wave(sf.g, s, sf.w, sf.h, tA, tB, { pt, grid: true, dots: true, band: true });
}
