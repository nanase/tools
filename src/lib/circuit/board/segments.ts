/** 電流の経路を線分に分け、同じ線を通る経路の電流を足せるようにする */
import type { Pt } from '@lib/circuit/parts';

/** 電流の経路: k は 電流の名前。p は折れ線の並び（部品の中を描かない所では途切れる） */
export interface Branch {
  k: string;
  p: Pt[][];
}

/** 粒の間隔（回路図の座標） */
export const GAP = 14;
/** 端 from から GAP の整数倍の位置のうち、x に最も近いもの。角と分かれ道をここに置くと、線のつなぎ目で粒の間隔が変わらない */
export const snap = (from: number, x: number): number => from + Math.round((x - from) / GAP) * GAP;

/** 経路の折れ線を、ほかの頂点のある位置で切った線分。dir は経路の向きが線分の向き（a → b）と同じなら 1 */
export interface Seg {
  a: Pt;
  b: Pt;
  len: number;
  /** [経路の番号, 向き] */
  of: [number, 1 | -1][];
}

const onSeg = (p: Pt, a: Pt, b: Pt) => {
  const cr = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (Math.abs(cr) > 1e-6) return false;
  const t =
    Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? (p[0] - a[0]) / (b[0] - a[0]) : (p[1] - a[1]) / (b[1] - a[1]);
  return t > 1e-9 && t < 1 - 1e-9;
};
const key = (p: Pt) => `${p[0]},${p[1]}`;

/** 経路の線をほかの経路の頂点で切りそろえ、同じ線分を通る経路をまとめる */
export function segments(branches: Branch[]): Seg[] {
  const pts: Pt[] = [];
  const seen = new Set<string>();
  for (const b of branches)
    for (const line of b.p)
      for (const p of line)
        if (!seen.has(key(p))) {
          seen.add(key(p));
          pts.push(p);
        }
  const map = new Map<string, Seg>();
  branches.forEach((br, bi) => {
    for (const line of br.p)
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i] as Pt,
          b = line[i + 1] as Pt;
        const cut = pts
          .filter((p) => onSeg(p, a, b))
          .sort((p, q) => Math.hypot(p[0] - a[0], p[1] - a[1]) - Math.hypot(q[0] - a[0], q[1] - a[1]));
        const chain = [a, ...cut, b];
        for (let j = 0; j + 1 < chain.length; j++) {
          const p = chain[j] as Pt,
            q = chain[j + 1] as Pt;
          const fwd = key(p) < key(q),
            k = fwd ? `${key(p)}|${key(q)}` : `${key(q)}|${key(p)}`;
          let s = map.get(k);
          if (!s) {
            const [s0, s1] = fwd ? [p, q] : [q, p];
            s = { a: s0, b: s1, len: Math.hypot(s1[0] - s0[0], s1[1] - s0[1]), of: [] };
            map.set(k, s);
          }
          s.of.push([bi, fwd ? 1 : -1]);
        }
      }
  });
  return [...map.values()].filter((s) => s.len > 0.01);
}
