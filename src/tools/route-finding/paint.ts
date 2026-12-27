/** 地図の下地・調べた範囲・見つけた道の描画。どれも m の座標で描く。m を px に直す変換は、呼ぶ側が設定しておく */
import { cssVars } from '@lib/ui/theme';
import { canEnter, lineOf, type Network } from './network';
import type { Ground } from './places';
import type { Result } from './search';

export type G2 = CanvasRenderingContext2D;

const NAMES = [
  'land',
  'water',
  'park',
  'case',
  'minor',
  'main',
  'main-case',
  'mark',
  'rail',
  'halo-map',
  'water-t',
  'park-t',
  'road-t',
  'text',
  'e0',
  'e1',
  'e2',
  'e3',
  'b0',
  'b1',
  'b2',
  'b3',
  'open',
  'route',
  'halo',
  'ban',
  'start',
  'goal',
] as const;
export type Colors = Record<(typeof NAMES)[number], string>;
/** style.css の --rtf-* を読む */
export function readColors(): Colors {
  const css = cssVars();
  return Object.fromEntries(NAMES.map((k) => [k, css(`--rtf-${k}`)])) as Colors;
}

export interface Scale {
  /** 1 m の px */
  k: number;
  /** 線の太さの倍率 */
  w: number;
}

/** 道の種類ごとの太さ [px] */
const ROAD_PX = [1.7, 3, 4.4, 5];

export const trace = (g: G2, p: ArrayLike<number>): void => {
  g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
};

/* ---------- 下地 ---------- */
export function drawGround(g: G2, n: Network, q: Ground, C: Colors, z: Scale): void {
  const px = 1 / z.k;
  const fill = (areas: number[][][], color: string): void => {
    g.fillStyle = color;
    for (const rings of areas) {
      g.beginPath();
      for (const p of rings) {
        trace(g, p);
        g.closePath();
      }
      g.fill('evenodd');
    }
  };
  const stroke = (lines: number[][], width: number, color: string, dash: number[] = []): void => {
    g.beginPath();
    for (const p of lines) trace(g, p);
    g.lineWidth = width * px;
    g.strokeStyle = color;
    g.setLineDash(dash.map((v) => v * px));
    g.stroke();
    g.setLineDash([]);
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.fillStyle = C.land;
  g.fillRect(0, 0, n.W, n.H);
  fill(q.parks, C.park);
  stroke(q.streams, 1.4 * z.w, C.water);
  fill(q.water, C.water);

  const byClass: number[][][] = ROAD_PX.map(() => []);
  n.roads.forEach((r, k) => {
    byClass[r.cls].push(lineOf(n, k));
  });
  for (const r of q.unused) byClass[r.cls].push(r.line);
  byClass.forEach((lines, cls) => {
    const w = ROAD_PX[cls] * z.w;
    stroke(lines, w + (cls ? 1.6 : 0.9), C[cls ? 'main-case' : 'case']);
    stroke(lines, w, C[cls ? 'main' : 'minor']);
  });

  stroke(q.tram, 1, C.rail);
  g.lineCap = 'butt';
  stroke(q.rail, 3 * z.w, C.rail);
  stroke(q.rail, 1.6 * z.w, C.land, [5, 5]);
  g.lineCap = 'round';
}

/** 一方通行の向きのマーク。短い道には付けない */
export function drawOneWay(g: G2, n: Network, C: Colors, z: Scale): void {
  const s = (1.5 * z.w) / z.k;
  g.beginPath();
  n.roads.forEach((r, k) => {
    if (!r.one || r.len <= 45) return;
    const p = lineOf(n, k),
      i = Math.floor(p.length / 4) * 2,
      dx = p[i] - p[i - 2],
      dy = p[i + 1] - p[i - 1],
      l = Math.hypot(dx, dy) || 1,
      ux = (dx / l) * s,
      uy = (dy / l) * s,
      x = (p[i - 2] + p[i]) / 2,
      y = (p[i - 1] + p[i + 1]) / 2;
    g.moveTo(x - ux - uy, y - uy + ux);
    g.lineTo(x + ux, y + uy);
    g.lineTo(x - ux + uy, y - uy - ux);
  });
  g.strokeStyle = C.mark;
  g.lineWidth = (0.8 * z.w) / z.k;
  g.stroke();
}

/* ---------- 調べた範囲 ---------- */
const rgb = (hex: string): number[] => {
  const v = hex.length === 4 ? hex.replace(/[^#]/g, '$&$&') : hex;
  return [1, 3, 5].map((i) => Number.parseInt(v.slice(i, i + 2), 16));
};
/** 近い順の色。0〜1 の割合を 4 色の間の色にする */
function ramp(stops: string[]): (u: number) => string {
  const s = stops.map(rgb);
  return (u) => {
    const x = Math.max(0, Math.min(2.999, u * 3)),
      i = Math.floor(x),
      f = x - i;
    return `rgb(${s[i].map((v, j) => Math.round(v + (s[i + 1][j] - v) * f)).join()})`;
  };
}

/** 面の太さ [m]。隣の通りまで届き、調べた範囲がひと続きに見える */
const AREA_M = 74;

export interface SpreadInput {
  n: Network;
  r: Result;
  C: Colors;
  z: Scale;
  closed: ReadonlySet<number>;
  /** 最も遠い色にする長さか時間 */
  far: number;
}

/** 確定した道と面を、確定した順に描き足していく */
export class Spread {
  /** 候補（隣が確定し、まだ確定していない交差点） */
  readonly open = new Set<number>();
  private at = 0;
  private readonly done: Uint8Array[];
  private readonly color: ((u: number) => string)[];

  /** area は面、road は道を描く先。縮小図では同じ canvas に描く */
  constructor(
    private readonly area: G2,
    private readonly road: G2,
    private readonly q: SpreadInput,
  ) {
    const { n, C } = q;
    this.done = [0, 1].map(() => new Uint8Array(n.xs.length));
    this.color = [ramp([C.e0, C.e1, C.e2, C.e3]), ramp([C.b0, C.b1, C.b2, C.b3])];
    for (const g of [area, road]) {
      g.lineCap = 'round';
      g.lineJoin = 'round';
    }
  }

  /** count 個目の交差点まで描き足す */
  to(count: number): void {
    const { area, road, done, open } = this,
      { n, r, z, closed, far } = this.q,
      end = Math.min(count, r.order.length);
    for (; this.at < end; this.at++) {
      const v = r.order[this.at],
        side = r.side[this.at],
        color = this.color[side](r.reach[this.at] / far);
      done[side][v] = 1;
      open.delete(v);
      area.strokeStyle = color;
      area.fillStyle = color;
      road.strokeStyle = color;
      area.beginPath();
      area.arc(n.xs[v], n.ys[v], AREA_M / 2, 0, 7);
      area.fill();
      for (let e = n.head[v]; e < n.head[v + 1]; e++) {
        const u = n.to[e],
          k = n.via[e];
        if (closed.has(k)) continue;
        if (!done[side][u]) {
          if (!done[1 - side][u] && canEnter(n.roads[k], v, side === 1)) open.add(u);
          continue;
        }
        const p = lineOf(n, k);
        area.lineWidth = AREA_M;
        area.beginPath();
        trace(area, p);
        area.stroke();
        road.lineWidth = (ROAD_PX[n.roads[k].cls] * z.w + 0.6) / z.k;
        road.beginPath();
        trace(road, p);
        road.stroke();
      }
    }
  }
}

export function drawOpen(g: G2, n: Network, open: Iterable<number>, C: Colors, z: Scale): void {
  g.fillStyle = C.open;
  g.strokeStyle = C.e0;
  g.lineWidth = 1.5 / z.k;
  for (const v of open) {
    g.beginPath();
    g.arc(n.xs[v], n.ys[v], (3 * z.w) / z.k, 0, 7);
    g.fill();
    g.stroke();
  }
}

/* ---------- 見つけた道と通行止め ---------- */
/** 見つけた道の形を 1 本の線にする */
export function routeLine(n: Network, r: Result): number[] {
  const p: number[] = [];
  r.roads.forEach((k, i) => {
    const q = lineOf(n, k);
    if (n.roads[k].a !== r.nodes[i]) {
      const back: number[] = [];
      for (let j = q.length - 2; j >= 0; j -= 2) back.push(q[j], q[j + 1]);
      p.push(...back.slice(i ? 2 : 0));
    } else p.push(...q.slice(i ? 2 : 0));
  });
  return p;
}

/** 見つけた道を、出発点から割合 u まで描く */
export function drawRoute(g: G2, p: readonly number[], C: Colors, z: Scale, u = 1): void {
  if (p.length < 4) return;
  let all = 0;
  for (let i = 2; i < p.length; i += 2) all += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  let left = all * u;
  const o = [p[0], p[1]];
  for (let i = 2; i < p.length && left > 0; i += 2) {
    const dx = p[i] - p[i - 2],
      dy = p[i + 1] - p[i - 1],
      l = Math.hypot(dx, dy),
      f = Math.min(1, left / (l || 1));
    o.push(p[i - 2] + dx * f, p[i - 1] + dy * f);
    left -= l;
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [w, color] of [
    [9.5, C.halo],
    [5.6, C.route],
  ] as const) {
    g.beginPath();
    trace(g, o);
    g.lineWidth = (w * z.w) / z.k;
    g.strokeStyle = color;
    g.stroke();
  }
}

/** 通行止めの道。赤い破線と、中ほどの進入禁止のマーク */
export function drawClosed(g: G2, n: Network, closed: Iterable<number>, C: Colors, z: Scale): void {
  const px = 1 / z.k,
    s = 5.5 * Math.max(0.85, z.w) * px;
  for (const k of closed) {
    const p = lineOf(n, k),
      h = Math.floor(p.length / 4) * 2,
      [x, y] = p.length > 4 ? [p[h], p[h + 1]] : [(p[0] + p[2]) / 2, (p[1] + p[3]) / 2];
    g.beginPath();
    trace(g, p);
    g.lineWidth = 6 * px;
    g.strokeStyle = C.halo;
    g.stroke();
    g.setLineDash([4 * px, 4 * px]);
    g.lineWidth = 3 * px;
    g.strokeStyle = C.ban;
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.arc(x, y, s * 1.55, 0, 7);
    g.fillStyle = C.ban;
    g.fill();
    g.beginPath();
    g.moveTo(x - s * 0.75, y);
    g.lineTo(x + s * 0.75, y);
    g.lineWidth = 2.4 * px;
    g.strokeStyle = '#fff';
    g.stroke();
  }
}
