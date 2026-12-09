/** SPI のページの図: ビットの升、8 個の升のレジスタ、線を進むビット */

import { mix } from '@lib/gfx/color';
import { type Bit, type Sim, type Snap, sampledSince, valAt } from './bus';
import { bad, COL, font, type G } from './paint';

const ease = (u: number) => {
  const x = Math.max(0, Math.min(1, u));
  return x * x * (3 - 2 * x);
};
/** ビットが線を進む時間と、レジスタが 1 升ずれる時間（どちらも半周期に対する割合） */
const TRAVEL = 0.85,
  SLIDE = 0.7;

const srcCol = (b: Bit) => (b.src < 0 ? COL.grid2 : b.src === 0 ? COL.m : COL.s);
const onCol = (b: Bit) => (b.src < 0 ? COL.ink : b.src === 0 ? COL.onm : COL.ons);
/** 升。大きければ値の数字、小さければ 1 を塗り 0 を枠で示す。不定は「?」 */
function cell(g: G, x: number, y: number, s: number, b: Bit): void {
  const big = s >= 11,
    ng = bad(b),
    col = ng ? COL.warn : srcCol(b);
  if (big || b.v === 1 || ng) {
    g.fillStyle = ng ? mix(COL.warn, COL.screen, big ? 0.55 : 0.2) : col;
    g.fillRect(x, y, s, s);
  } else {
    g.fillStyle = COL.screen;
    g.fillRect(x, y, s, s);
  }
  g.strokeStyle = ng ? COL.warn : big ? COL.grid2 : col;
  g.lineWidth = ng || !big ? 1.4 : 1;
  g.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  if (big) {
    font(g, Math.min(15, Math.round(s * 0.66)), 700, true);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = ng ? COL.ink : onCol(b);
    g.fillText(b.why ? '?' : String(b.v), x + s / 2, y + s / 2 + 1);
  }
}

/** レジスタの寸法: 8 個の升と、右隣の入口の 1 升 */
interface Reg {
  x: number;
  y: number;
  cs: number;
  gx: number;
  p: number;
  mid: number;
  /** 出口（0 番の升）の中心 */
  out: number;
  /** 入口の升の中心 */
  slot: number;
  w: number;
}
export const regGeo = (x: number, y: number, cs: number): Reg => {
  const gx = Math.max(1, cs * 0.12),
    p = cs + gx;
  return { x, y, cs, gx, p, mid: y + cs / 2, out: x + cs / 2, slot: x + 8 * p + cs / 2, w: 8 * p - gx };
};
/** 送り出した 0 番の升は、線の上を進んでいる間は点線の空き */
export const isSent = (st: Snap) => !!st.o && st.o === st.reg[0] && st.kind !== 'sample';
/** 8 個の升。読み取りの直後は 1 升右からゆっくり寄せる（入口の升が 7 番へ入る） */
export function regDraw(g: G, st: Snap, R: Reg, pt: number, s: Sim, sent: boolean): void {
  g.strokeStyle = COL.grid2;
  g.lineWidth = 1;
  g.setLineDash([2, 2]);
  g.strokeRect(R.slot - R.cs / 2 + 0.5, R.y + 0.5, R.cs - 1, R.cs - 1);
  g.setLineDash([]);
  const u = st.kind === 'sample' ? ease((pt - st.t) / (SLIDE * s.h)) : 1,
    off = (1 - u) * R.p;
  for (let k = 0; k < 8; k++) cell(g, R.x + k * R.p + off, R.y, R.cs, st.reg[k]);
  if (sent) {
    g.fillStyle = COL.screen;
    g.fillRect(R.x, R.y, R.cs, R.cs);
    g.setLineDash([2, 2]);
    g.strokeStyle = COL.ink3;
    g.strokeRect(R.x + 0.5, R.y + 0.5, R.cs - 1, R.cs - 1);
    g.setLineDash([]);
  }
}
/** 折れ線 pts の上で u（0〜1）の位置 */
function along(pts: [number, number][], u: number): [number, number] {
  const seg: number[] = [];
  let L = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(l);
    L += l;
  }
  let q = Math.max(0, Math.min(1, u)) * L;
  for (let i = 0; i < seg.length; i++) {
    if (q <= seg[i] || i === seg.length - 1) {
      const f = seg[i] ? Math.min(1, q / seg[i]) : 0;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
    }
    q -= seg[i];
  }
  return pts[pts.length - 1];
}
/** 送り手 src の出口から受け手 dst の入口へ進むビット。入口で待ち、受け手が読むとレジスタの中へ入る */
export function flowPip(
  g: G,
  s: Sim,
  pt: number,
  src: number,
  dst: number,
  pts: [number, number][],
  size: number,
): void {
  const e = valAt(s.out[src], pt);
  if (!e.b || e.v === 'z' || e.b.idle || e.t < s.tCs) return;
  if (sampledSince(s.devs[dst], e.t, pt)) return;
  const [x, y] = along(pts, ease((pt - e.t) / (TRAVEL * s.h)));
  cell(g, x - size / 2, y - size / 2, size, e.b);
}
