/** 組み合わせの回路の配置（DOM に依存しない）: 値に合う部品の種類、直列・並列の並べ方、足の位置と配線 */
import type { Pt } from '@lib/gfx/iso';
import { type Cand, codeOf, conn, type Node } from './model';
import type { Ty } from './params';

/* ---------- 部品の種類 ---------- */
export type Kind = 'res' | 'cement' | 'disc' | 'film' | 'can' | 'coin' | 'air' | 'choke' | 'toroid';
/**
 * 値の範囲に合う実物の種類。色の並びで表せない小さい値（0.1 Ω・0.1 µH 未満と、1 Ω・1 µH 未満で有効数字 3 桁の値）は、
 * 色の線を持たないセメント抵抗と空芯コイルにする
 */
export function kindOf(v: number, ty: Ty): Kind {
  const u = v * (1 + 1e-9);
  if (ty === 'C') return u < 1e-8 ? 'disc' : u < 1e-6 ? 'film' : u < 0.1 ? 'can' : 'coin';
  if (ty === 'L' && u >= 0.1) return 'toroid';
  if (codeOf(v, ty)) return ty === 'R' ? 'res' : 'choke';
  return ty === 'R' ? 'cement' : 'air';
}
/** 電解コンデンサの大きさの倍率（1 µF で 0.8、0.1 F で 1.2） */
export const canK = (v: number): number => 0.8 + 0.08 * Math.max(0, Math.min(5, Math.log10(v) + 6));

/* ---------- 配置 ---------- */
export interface Cell {
  /** 幅、端子の高さから奥・手前へ取る長さ、部品の足の位置（中央から） */
  w: number;
  up: number;
  dn: number;
  pad: number;
}
/** 部品の種類ごとに取る場所。奥へは部品の高さの分、手前へは値の文字の分を取る */
export function cellOf(k: Kind, v: number): Cell {
  switch (k) {
    case 'can':
      return { w: 76, up: 20 + 25 * canK(v), dn: 16 + 13.5 * canK(v), pad: 13.5 * canK(v) + 9 };
    case 'coin':
      return { w: 76, up: 35, dn: 34, pad: 26 };
    case 'disc':
      return { w: 76, up: 31, dn: 25, pad: 10 };
    case 'film':
      return { w: 76, up: 32, dn: 27, pad: 26 };
    case 'air':
      return { w: 76, up: 25, dn: 27, pad: 28 };
    case 'toroid':
      return { w: 76, up: 26, dn: 39, pad: 27 };
    default:
      return { w: 76, up: 21, dn: 29, pad: 35 };
  }
}
/** 直列の間隔、並列の組どうしの間隔、並列の両側の縦の線までの長さ */
const GAP = 10,
  GAP_PAR = 20,
  BUS = 14;

export interface Item {
  v: number;
  k: Kind;
  x: number;
  y: number;
  pad: number;
}
/** 面の座標（y は奥が正）で並べた回路 */
export interface Plan {
  w: number;
  h: number;
  /** 両端の端子の y */
  y: number;
  items: Item[];
  wires: Pt[][];
  joints: Pt[];
}
interface Lay {
  w: number;
  h: number;
  y: number;
  d: (g: Plan, px: number, py: number) => void;
}
function lay(x: Node, ty: Ty): Lay {
  if (typeof x === 'number') {
    const k = kindOf(x, ty),
      c = cellOf(k, x);
    return {
      w: c.w,
      h: c.up + c.dn,
      y: c.up,
      d: (g, px, py) => {
        const cx = px + c.w / 2,
          y = -(py + c.up);
        g.items.push({ v: x, k, x: cx, y, pad: c.pad });
        g.wires.push(
          [
            [px, y],
            [cx - c.pad, y],
          ],
          [
            [cx + c.pad, y],
            [px + c.w, y],
          ],
        );
      },
    };
  }
  const cs = x.c.map((c) => lay(c, ty));
  if (conn(x.o, ty) === 'ser') {
    const up = Math.max(...cs.map((c) => c.y)),
      dn = Math.max(...cs.map((c) => c.h - c.y)),
      /* 並列の組が隣り合う所は、縦の線が近づきすぎないよう離す */
      gap = (i: number) => (i === 0 ? 0 : typeof x.c[i] === 'object' && typeof x.c[i - 1] === 'object' ? GAP_PAR : GAP);
    return {
      w: cs.reduce((s, c, i) => s + c.w + gap(i), 0),
      h: up + dn,
      y: up,
      d: (g, px, py) => {
        let cx = px;
        cs.forEach((c, i) => {
          if (i)
            g.wires.push([
              [cx, -(py + up)],
              [cx + gap(i), -(py + up)],
            ]);
          cx += gap(i);
          c.d(g, cx, py + up - c.y);
          cx += c.w;
        });
      },
    };
  }
  const iw = Math.max(...cs.map((c) => c.w)),
    w = iw + 2 * BUS;
  let h = 0;
  const tops = cs.map((c) => {
    const t = h;
    h += c.h;
    return t;
  });
  const ys = cs.map((c, i) => tops[i] + c.y),
    mid = (ys[0] + ys[ys.length - 1]) / 2,
    /* 中央に近い段があれば、出入りの線をその段にそろえる */
    my = ys.slice(1, -1).find((y) => Math.abs(y - mid) < 14) ?? mid;
  return {
    w,
    h,
    y: my,
    d: (g, px, py) => {
      const y0 = -(py + ys[0]),
        y1 = -(py + ys[ys.length - 1]);
      for (const bx of [px, px + w]) {
        g.wires.push([
          [bx, y0],
          [bx, y1],
        ]);
        g.joints.push([bx, -(py + my)]);
      }
      cs.forEach((c, i) => {
        const cx = px + BUS + (iw - c.w) / 2,
          y = -(py + ys[i]);
        g.wires.push(
          [
            [px, y],
            [cx, y],
          ],
          [
            [cx + c.w, y],
            [px + w, y],
          ],
        );
        c.d(g, cx, py + tops[i]);
        if (i && i < cs.length - 1) g.joints.push([px, y], [px + w, y]);
      });
    },
  };
}
export function planOf(c: Cand, ty: Ty): Plan {
  const L = lay(c.tr, ty),
    g: Plan = { w: L.w, h: L.h, y: -L.y, items: [], wires: [], joints: [] };
  L.d(g, 0, 0);
  /* 同じ所に重なる接続点（奇数本の並列の中央）を 1 つにする */
  g.joints = g.joints.filter((p, i) => g.joints.findIndex((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5) === i);
  g.wires = g.wires.filter(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01);
  return g;
}
