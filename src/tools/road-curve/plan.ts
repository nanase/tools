/** 上から見た 2 本のカーブの形。外側へ伸ばした線の長さで、曲がりのきつさを表す */
import { surface } from '@lib/gfx/wave-canvas';
import { LANE, type Run, shotAt } from './drive';
import type { Plot } from './graph';
import { type Css, type G2, path, ZONE } from './ink';
import { zones } from './line';

type XY = readonly [number, number];
/** 形を分ける数・図の余白 [px] */
const N = 200,
  PAD = 14;

/** 四角（左の端 x0、幅 w、高さ h）の中に、1 本のカーブと車の位置を描く。kmax は、いちばんきつい所の曲率 [1/m] */
function shape(g: G2, r: Run, t: number, x0: number, w: number, h: number, kmax: number, col: string, css: Css): void {
  const { line } = r,
    before = Math.max(24, line.len * 0.14),
    at = (j: number): number => ((line.len + 2 * before) * j) / N - before,
    way: XY[] = [],
    tips: XY[] = [];
  for (let j = 0; j <= N; j++) {
    const p = line.at(at(j)),
      o = (-line.k(at(j)) / kmax) * line.len * 0.2;
    way.push([p.x, p.y]);
    tips.push([p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o]);
  }
  /* 進む向きを上にして、四角に収める */
  const all = [...way, ...tips],
    span = (i: 0 | 1): XY => [Math.min(...all.map((q) => q[i])), Math.max(...all.map((q) => q[i]))],
    [ahead0, ahead1] = span(0),
    [right0, right1] = span(1),
    k = Math.min((w - 2 * PAD) / (right1 - right0), (h - 2 * PAD) / (ahead1 - ahead0)),
    put = ([x, y]: XY): XY => [x0 + w / 2 + (y - (right0 + right1) / 2) * k, h / 2 - (x - (ahead0 + ahead1) / 2) * k];
  for (const z of zones(line)) {
    const inside = way.flatMap((_, j) => (at(j) >= z.from - 0.01 && at(j) <= z.to + 0.01 ? [j] : []));
    if (inside.length < 2) continue;
    const base = inside.map((j) => put(way[j])),
      edge = inside.map((j) => put(tips[j]));
    g.strokeStyle = ZONE[z.kind];
    g.fillStyle = ZONE[z.kind];
    g.globalAlpha = 0.2;
    path(g, [...base, ...edge.toReversed()]);
    g.fill();
    g.globalAlpha = 0.9;
    g.lineWidth = 1.4;
    for (let j = 0; j < base.length; j += 4) {
      path(g, [base[j], edge[j]]);
      g.stroke();
    }
    g.lineWidth = 2;
    path(g, edge);
    g.stroke();
    g.globalAlpha = 1;
  }
  g.lineJoin = 'round';
  g.strokeStyle = css('--ink');
  g.lineWidth = Math.max(3.5, LANE * k);
  path(g, way.map(put));
  g.stroke();
  const { shot } = shotAt(r, t);
  if (shot.s <= -before || shot.s >= line.len + before) return;
  g.beginPath();
  g.arc(...put([shot.x, shot.y]), 7, 0, 7);
  g.fillStyle = col;
  g.fill();
  g.strokeStyle = css('--surface');
  g.lineWidth = 2.5;
  g.stroke();
}

export function plan(cv: HTMLCanvasElement, p: Plot, css: Css): void {
  const q = surface(cv);
  if (!q) return;
  const { g, w, h } = q,
    half = w / 2,
    kmax = 1 / Math.min(...p.runs.map((r) => r.line.spec.r));
  g.clearRect(0, 0, w, h);
  p.runs.forEach((r, i) => {
    shape(g, r, p.t, i * half, half, h, kmax, p.cols[i], css);
  });
  g.strokeStyle = css('--line');
  g.lineWidth = 1;
  path(g, [
    [half + 0.5, 6],
    [half + 0.5, h - 6],
  ]);
  g.stroke();
}
