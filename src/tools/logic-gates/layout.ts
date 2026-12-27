/** 回路の配線の道筋と、ピンの位置・大きさ・段数。サンプルから描く前の下ごしらえをする */

import { BACK, type GateType, gh, gw, NEG, ORT, PITCH } from '@lib/logic/gate-shape';
import { isGate } from './gates';
import type { Node, Sample, Wire } from './types';

export interface Seg {
  /** 値を運ぶ部品の id */
  s: string;
  d: string;
}
export interface Prepared {
  c: Sample;
  N: Map<string, Node>;
  inputs: Node[];
  outputs: Node[];
  gates: (Node & { t: GateType })[];
  segs: Seg[];
  dots: { s: string; x: number; y: number }[];
  /** viewBox（x・y・幅・高さ） */
  box: [number, number, number, number];
  gateCount: number;
  /** 入力から出力までの最長のゲートの数（ループのある回路は null） */
  depth: number | null;
}
const cache = new Map<string, Prepared>();
export const outPin = (n: Node): [number, number] =>
  n.t === 'in'
    ? [n.x + 40, n.y]
    : n.t === 'j' || n.t === 'out'
      ? [n.x, n.y]
      : [n.x + gw(n.t) + (NEG[n.t] ? 7 : 0), n.y];
const pinY = (n: Node, i: number): number => n.y + (i - (n.ins.length - 1) / 2) * PITCH;
export function inPin(n: Node, i: number): [number, number] {
  if (n.t === 'out' || n.t === 'j' || n.t === 'in') return [n.x, n.y];
  const y = pinY(n, i);
  let x = n.x;
  if (ORT[n.t]) {
    const h = gh(n.ins.length),
      t = (y - (n.y - h / 2)) / h;
    x += 2 * t * (1 - t) * BACK;
  }
  return [x, y];
}
/** 文字の幅のおおよそ [px] */
export const textW = (s: string, a = 8): number => [...s].reduce((p, ch) => p + (ch.charCodeAt(0) > 255 ? 13.5 : a), 0);

export function prep(c: Sample): Prepared {
  const hit = cache.get(c.id);
  if (hit) return hit;
  const N = new Map(c.nodes.map((n) => [n.id, n]));
  const cons = new Map<string, { n: Node; i: number; e: Wire }[]>();
  for (const n of c.nodes)
    n.ins.forEach((e, i) => {
      const a = cons.get(e.s) ?? [];
      a.push({ n, i, e });
      cons.set(e.s, a);
    });
  const segs: Seg[] = [],
    dots: Prepared['dots'] = [];
  const seg = (s: string, d: string) => segs.push({ s, d });
  for (const [sid, list] of cons) {
    const s = N.get(sid);
    if (!s) throw new Error(`${c.id}: ${sid} がない`);
    const [px, py] = outPin(s);
    const def = list.filter((k) => k.e.x == null && !k.e.p);
    const useBus = def.length > 0 && (s.bus != null || s.t === 'j' || def.length >= 2);
    if (useBus) {
      const bx = s.t === 'j' ? s.x : (s.bus ?? px + 14);
      const ys = def.map((k) => inPin(k.n, k.i)[1]);
      const lo = Math.min(py, ...ys),
        hi = Math.max(py, ...ys);
      if (bx > px) seg(sid, `M${px} ${py}H${bx}`);
      if (hi > lo) seg(sid, `M${bx} ${lo}V${hi}`);
      for (const y of new Set([py, ...ys])) {
        const deg = (ys.includes(y) ? 1 : 0) + (y > lo ? 1 : 0) + (y < hi ? 1 : 0) + (y === py ? 1 : 0);
        if (deg >= 3) dots.push({ s: sid, x: bx, y });
      }
      for (const k of def) {
        const [tx, ty] = inPin(k.n, k.i);
        seg(sid, `M${bx} ${ty}H${tx}`);
      }
    } else
      for (const k of def) {
        const [tx, ty] = inPin(k.n, k.i);
        if (ty === py) seg(sid, `M${px} ${py}H${tx}`);
        else {
          let xm = tx - 12;
          if (xm <= px) xm = (px + tx) / 2;
          seg(sid, `M${px} ${py}H${xm}V${ty}H${tx}`);
        }
      }
    for (const k of list) {
      const [tx, ty] = inPin(k.n, k.i);
      if (k.e.x != null) {
        seg(sid, `M${px} ${py}H${k.e.x}V${ty}H${tx}`);
        if (k.e.dot) dots.push({ s: sid, x: k.e.x, y: py });
      } else if (k.e.p) {
        let d = `M${px} ${py}`,
          lx = px,
          ly = py;
        for (const [x, y] of k.e.p) {
          d += `L${x} ${y}`;
          lx = x;
          ly = y;
        }
        if (ly !== ty) d += `L${lx} ${ty}`;
        d += `L${tx} ${ty}`;
        seg(sid, d);
        if (k.e.dot) dots.push({ s: sid, x: k.e.p[0][0], y: k.e.p[0][1] });
      }
    }
  }
  /* 大きさ（ラベルの幅を含める） */
  let x0 = -40,
    y0 = 1e9,
    x1 = 0,
    y1 = -1e9;
  for (const n of c.nodes) {
    const h = isGate(n.t) ? gh(n.ins.length) / 2 : 14;
    y0 = Math.min(y0, n.y - h);
    y1 = Math.max(y1, n.y + h);
    if (n.t === 'out') x1 = Math.max(x1, n.x + 34 + textW(n.lb) + 6);
    else x1 = Math.max(x1, outPin(n)[0]);
    if (n.t === 'in') x0 = Math.min(x0, -12 - textW(n.lb, 8.5));
    for (const e of n.ins)
      if (e.p)
        for (const [, y] of e.p) {
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
  }
  /* 段数（輪があれば null） */
  const memo = new Map<string, number>(),
    stack = new Set<string>();
  let loop = false;
  const depth = (id: string): number => {
    const n = N.get(id);
    if (!n || n.t === 'in') return 0;
    const m = memo.get(id);
    if (m != null) return m;
    if (stack.has(id)) {
      loop = true;
      return 0;
    }
    stack.add(id);
    const d = Math.max(0, ...n.ins.map((e) => depth(e.s))) + (isGate(n.t) ? 1 : 0);
    stack.delete(id);
    memo.set(id, d);
    return d;
  };
  const outputs = c.nodes.filter((n) => n.t === 'out');
  const dep = Math.max(...outputs.map((n) => depth(n.id)));
  const gates = c.nodes.filter((n): n is Node & { t: GateType } => isGate(n.t));
  const p: Prepared = {
    c,
    N,
    inputs: c.nodes.filter((n) => n.t === 'in'),
    outputs,
    gates,
    segs,
    dots,
    box: [x0, y0 - 10, x1 - x0, y1 - y0 + 20],
    gateCount: gates.length,
    depth: loop ? null : dep,
  };
  cache.set(c.id, p);
  return p;
}
