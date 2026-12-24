/** 同じ電位の配線をたどる。粒の道と、つながっているかの検査（test/ac-adapter.test.ts）で使う */
import { NETS, THIN, type XZ } from './circuit';

/** 組 n の配線の折れ線と幅 */
export const linesOf = (n: string): { ps: readonly XZ[]; w: number }[] => [
  ...NETS[n].t.map((ps) => ({ ps, w: NETS[n].w })),
  ...(THIN[n] ?? []).map((ps) => ({ ps, w: 1 })),
];
const K = (q: XZ) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`;
/** 点 q が線分 ab の上にあるか */
export const onSeg = (q: XZ, a: XZ, b: XZ): boolean => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return Math.abs(Math.hypot(q[0] - a[0], q[1] - a[1]) + Math.hypot(q[0] - b[0], q[1] - b[1]) - l) < 1e-3;
};
/** 同じ電位の配線をたどって a から b へ行く折れ線。つながっていなければ null */
export function route(net: string, a: XZ, b: XZ): XZ[] | null {
  const segs = linesOf(net).flatMap(({ ps }) => ps.slice(1).map((q, i) => [ps[i], q] as const)),
    nodes = new Map<string, XZ>();
  for (const q of [a, b, ...segs.flat()]) nodes.set(K(q), q);
  const from = new Map<string, string>(),
    dist = new Map([[K(a), 0]]),
    todo = [K(a)];
  while (todo.length) {
    todo.sort((x, y) => (dist.get(x) ?? 0) - (dist.get(y) ?? 0));
    const k = todo.shift() as string,
      q = nodes.get(k) as XZ;
    for (const [s, e] of segs) {
      if (!onSeg(q, s, e)) continue;
      for (const [m, r] of nodes) {
        if (m === k || !onSeg(r, s, e)) continue;
        const d = (dist.get(k) ?? 0) + Math.hypot(r[0] - q[0], r[1] - q[1]);
        if (d + 1e-6 < (dist.get(m) ?? 1e9)) {
          dist.set(m, d);
          from.set(m, k);
          todo.push(m);
        }
      }
    }
  }
  if (K(a) !== K(b) && !from.has(K(b))) return null;
  const o: XZ[] = [];
  for (let k: string | undefined = K(b); k; k = from.get(k)) o.unshift(nodes.get(k) as XZ);
  return o;
}
