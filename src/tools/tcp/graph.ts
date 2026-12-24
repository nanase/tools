/** 送れる数の移り変わりのグラフと、送り手ごとの速度・回線の使用率の集計 */
import type { Pt } from '@lib/gfx/iso';
import type { Faces } from './colors';
import { cross, type G, line } from './draw';
import { BITS, RTT0, type Sample, type Sim, SLOTS } from './sim';

/** グラフの横の長さ [s] */
export const SPAN = 4;
/** 速度を平均する点の数（0.1 秒ごと） */
const MEAN = 20;

export function drawGraph(g: G, W: number, H: number, sim: Sim, dark: boolean, faces: readonly Faces[]): void {
  const h = sim.hist.filter((x) => x.t > sim.now - SPAN),
    top = Math.max(10, ...h.flatMap((x) => x.cwnd)) * 1.12,
    x0 = 28,
    X = (t: number): number => x0 + ((t - sim.now + SPAN) / SPAN) * (W - x0 - 6),
    Y = (v: number): number => H - 18 - (v / top) * (H - 26),
    step = top > 90 ? 50 : top > 36 ? 20 : top > 18 ? 10 : 5;
  g.font = '500 11px system-ui, sans-serif';
  g.fillStyle = dark ? '#a7afb5' : '#48505a';
  g.textAlign = 'right';
  for (let v = 0; v < top; v += step) {
    const y = Y(v);
    line(
      g,
      [
        [x0, y],
        [W - 6, y],
      ],
      dark ? '#2b3237' : '#dfe3de',
      1,
    );
    g.fillText(String(v), x0 - 6, y + 4);
  }
  g.textAlign = 'left';
  g.fillText(`${SPAN} 秒前`, x0, H - 3);
  g.textAlign = 'right';
  g.fillText('いま', W - 6, H - 3);
  for (let i = 0; i < SLOTS; i++) {
    const f = sim.slots[i],
      a = f ? h.filter((x) => x.t > f.born && x.cwnd[i] >= 0) : [];
    if (f && a.length)
      line(g, [...a.map((x): Pt => [X(x.t), Y(x.cwnd[i])]), [X(sim.now), Y(f.cc.cwnd)]], faces[i][1], 2.2);
  }
  for (const x of h)
    for (let i = 0; i < SLOTS; i++)
      if (x.drops[i] && x.t > (sim.slots[i]?.born ?? sim.now)) cross(g, [X(x.t), Y(x.cwnd[i])], 3);
}

export interface Totals {
  /** 送り手の場所ごとの、直前 2 秒の速度 [Mbps]。いなければ null */
  rates: (number | null)[];
  /** 直前 2 秒の、回線の使用率 0〜1 */
  use: number;
  /** いま送ると確認が戻るまでの時間 [s] */
  rtt: number;
  /** グラフの範囲で消えた数 */
  lost: number;
}
const sum = (a: readonly number[]): number => a.reduce((b, x) => b + x, 0);
export function totals(sim: Sim): Totals {
  const h: Sample[] = sim.hist.slice(-MEAN),
    rates = sim.slots.map((f, i) => {
      if (!f) return null;
      /* 替えた直後に前の送り手の分を混ぜない */
      const a = h.filter((x) => x.t > f.born).map((x) => x.rate[i]);
      return sum(a) / Math.max(1, a.length);
    });
  return {
    rates,
    use: Math.min(1, sum(h.map((x) => x.use)) / Math.max(1, h.length)),
    rtt: RTT0 + (sim.queue.length * BITS) / (sim.c.mbps * 1e6),
    lost: sum(sim.hist.filter((x) => x.t > sim.now - SPAN).map((x) => sum(x.drops))),
  };
}
