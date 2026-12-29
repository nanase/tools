/** UART のページの波形の図: 再生位置の前後の拡大と、通信全体の波形と文字 */
import { timeAtX, zoomWin as zoomWindow } from '@lib/bus/wave';
import type { G } from '@lib/gfx/board-parts';
import { surface } from '@lib/gfx/wave-canvas';
import { show } from './format';
import { frameLen, type Kind } from './line';
import { COL, frame, text } from './paint';
import { misread, type Sim } from './sim';

/** 波形の左の余白（名前の欄） */
const LEFT = 56;
const NAME: Record<Exclude<Kind, 'data'>, string> = { start: 'スタート', par: 'パリティ', stop: 'ストップ' };

/** 線の波形を a から b まで描く。再生位置 pt より後は薄くする */
function trace(
  g: G,
  s: Sim,
  X: (t: number) => number,
  [a, b]: readonly [number, number],
  pt: number,
  [hi, lo]: readonly [number, number],
  lw: number,
): void {
  const run = (t1: number) => {
    if (t1 <= a) return;
    const e = [a, ...s.line.edges(a, t1).filter((t) => t < t1), t1];
    g.beginPath();
    for (let i = 1; i < e.length; i++) {
      const y = s.line.at((e[i - 1] + e[i]) / 2) ? hi : lo;
      if (i === 1) g.moveTo(X(a), y);
      else g.lineTo(X(e[i - 1]), y);
      g.lineTo(X(e[i]), y);
    }
    g.stroke();
  };
  g.strokeStyle = COL.ch2;
  g.lineWidth = lw;
  g.lineJoin = 'round';
  g.globalAlpha = 0.3;
  run(b);
  g.globalAlpha = 1;
  run(Math.min(pt, b));
}

/** 拡大の範囲。幅 58 px に 1 ビットを目安に 6〜12 ビット */
export const zoomWin = (s: Sim, pt: number, w: number): { tA: number; tB: number } =>
  zoomWindow(s.T, pt, w, { px: 58, min: 6, max: 12 });

/** 再生位置の前後の拡大。上に送信側のビットの区切り、下に受信側の刻みと読み取った値を描く */
export function drawZoom(cv: HTMLCanvasElement, s: Sim, pt: number): void {
  const sf = surface(cv);
  if (!sf) return;
  const { g, w, h } = sf,
    { tA, tB } = zoomWin(s, pt, w),
    X = (t: number) => LEFT + ((t - tA) / (tB - tA)) * (w - LEFT - 8),
    hi = 28,
    lo = 92,
    bottom = 102,
    clock = 118;
  g.clearRect(0, 0, w, h);
  text(g, 'TX', 8, (hi + lo) / 2, 13, COL.ch2, 'left', true);
  text(g, '読み取り', 4, clock + 1, 11, COL.s, 'left');
  g.save();
  g.beginPath();
  g.rect(LEFT, 0, w - LEFT, h);
  g.clip();
  for (const f of s.tx)
    for (const [i, b] of f.bits.entries()) {
      const x0 = X(f.t0 + i * f.T),
        x1 = X(f.t0 + (i + 1) * f.T);
      if (x1 < LEFT || x0 > w) continue;
      if (b.k !== 'data') {
        g.fillStyle = COL.grid;
        g.fillRect(x0, 0, x1 - x0, bottom);
      }
      g.strokeStyle = COL.grid2;
      g.lineWidth = 1;
      g.setLineDash([2, 3]);
      g.beginPath();
      g.moveTo(Math.round(x0) + 0.5, 0);
      g.lineTo(Math.round(x0) + 0.5, bottom);
      g.stroke();
      g.setLineDash([]);
      const t = b.k === 'data' ? String(b.i + 1) : NAME[b.k];
      text(g, t, (x0 + x1) / 2, 11, b.k === 'data' ? 12 : Math.min(12, (x1 - x0 - 4) / 4), COL.sink, 'center');
    }
  trace(g, s, X, [tA, tB], pt, [hi, lo], 2.2);
  for (const r of s.rx) {
    const d = r.T / 16,
      n = r.reads.length * 16;
    if (r.t0 > pt || X(r.t0 + n * d) < LEFT || X(r.t0) > w) continue;
    g.fillStyle = COL.s;
    for (let i = 0; i <= n && r.t0 + i * d <= pt; i++) {
      const edge = i % 16 === 0,
        a = edge ? 7 : 3;
      g.globalAlpha = edge ? 1 : 0.5;
      g.fillRect(X(r.t0 + i * d) - 0.5, clock - a, edge ? 1.6 : 1, 2 * a);
    }
    g.globalAlpha = 1;
    for (const q of r.reads) {
      if (q.t > pt) break;
      const col = misread(r, q) ? COL.warn : COL.s,
        pts = q.raw.map((v, k) => [X(q.t + (k - 1) * d), v ? hi : lo] as const),
        /* 3 つの点の間が詰まる幅では、点を小さくして重なりを減らす */
        rad = Math.max(2.3, Math.min(3.2, (pts[1][0] - pts[0][0]) * 0.46));
      const dots = (rr: number, c: string) => {
        g.fillStyle = c;
        for (const [x, y] of pts) {
          g.beginPath();
          g.arc(x, y, rr, 0, 2 * Math.PI);
          g.fill();
        }
      };
      g.strokeStyle = col;
      g.globalAlpha = 0.35;
      g.lineWidth = 1;
      g.beginPath();
      for (const [x, y] of pts) {
        g.moveTo(x, y);
        g.lineTo(x, clock);
      }
      g.stroke();
      g.globalAlpha = 1;
      dots(rad + 1.6, COL.screen);
      dots(rad, col);
      text(g, String(q.v), X(q.t), clock + 20, 17, col, 'center', true);
    }
  }
  g.fillStyle = COL.ink;
  g.fillRect(X(pt) - 0.5, 20, 1.2, h - 20);
  g.restore();
}

/** 1 文字の範囲のバー。幅が足りなければ文字を省く */
function bar(g: G, x0: number, x1: number, y: number, t: string, col: string, on: boolean): void {
  if (x1 - x0 < 3) return;
  if (on) {
    g.globalAlpha = 0.14;
    g.fillStyle = col;
    g.fillRect(x0 + 1, y, x1 - x0 - 2, 20);
    g.globalAlpha = 1;
  }
  frame(g, x0 + 1, y, x1 - x0 - 2, 20, 2, null, col, 1.4);
  g.font = `700 13px ${COL.mono}`;
  if (g.measureText(t).width < x1 - x0 - 3) text(g, t, (x0 + x1) / 2, y + 10.5, 13, col, 'center', true);
}
/** 通信全体の波形と、送った文字・受信した文字。拡大している範囲を破線で囲む */
export function drawWhole(cv: HTMLCanvasElement, s: Sim, pt: number, zoomW: number): void {
  const sf = surface(cv);
  if (!sf) return;
  const { g, w, h } = sf,
    X = (t: number) => LEFT + (Math.max(0, Math.min(t, s.dur)) / s.dur) * (w - LEFT - 8);
  g.clearRect(0, 0, w, h);
  text(g, 'TX', 8, 25, 13, COL.ch2, 'left', true);
  text(g, '送信', 6, 60, 12, COL.m, 'left');
  text(g, '受信', 6, 86, 12, COL.s, 'left');
  trace(g, s, X, [0, s.dur], pt, [12, 38], 1.8);
  for (const f of s.tx) bar(g, X(f.t0), X(f.end), 50, show(f.byte), COL.m, f.t0 <= pt);
  for (const r of s.rx) {
    const on = r.end <= pt;
    bar(g, X(r.t0), X(r.t0 + frameLen(s.c.f) * r.T), 76, on ? show(r.byte) : '', on && !r.ok ? COL.warn : COL.s, on);
  }
  const { tA, tB } = zoomWin(s, pt, zoomW);
  g.setLineDash([3, 3]);
  g.strokeStyle = COL.ink;
  g.lineWidth = 1.2;
  g.strokeRect(X(tA), 3.5, X(tB) - X(tA), h - 7);
  g.setLineDash([]);
  g.fillStyle = COL.ink;
  g.fillRect(X(pt) - 0.5, 3, 1.2, h - 6);
}
/** 全体の図で押した位置の時刻 */
export const wholeAt = (cv: HTMLCanvasElement, s: Sim, clientX: number): number => timeAtX(cv, s.dur, clientX, LEFT);
