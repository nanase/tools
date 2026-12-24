/** 軸のまわりに回した形。a0〜a1 [°] だけを作り、切り口は別の形で返す */
import type { V3 } from './matrix';
import { type P2, Shape, triangles } from './shape';

const D = Math.PI / 180;
/** prof は [半径, 軸の位置] の閉じた輪郭（反時計回り） */
export function lathe(prof: readonly P2[], a0 = 0, a1 = 360): { skin: Shape; cap: Shape } {
  const skin = new Shape(),
    cap = new Shape(),
    n = Math.max(6, Math.round((a1 - a0) / 3)),
    m = prof.length;
  const flat = prof.map((p, i): P2 => {
    const q = prof[(i + 1) % m],
      l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
  });
  const mid = (a: P2, b: P2): P2 => {
    if (a[0] * b[0] + a[1] * b[1] < 0.9) return b;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  const at = (p: P2, a: number): V3 => [p[0] * Math.cos(a), p[0] * Math.sin(a), p[1]];
  for (let i = 0; i < m; i++) {
    const p = prof[i],
      q = prof[(i + 1) % m];
    if (p[0] < 1e-6 && q[0] < 1e-6) continue;
    const np = mid(flat[(i + m - 1) % m], flat[i]),
      nq = mid(flat[(i + 1) % m], flat[i]);
    for (let k = 0; k < n; k++) {
      const u = (a0 + ((a1 - a0) * k) / n) * D,
        v = (a0 + ((a1 - a0) * (k + 1)) / n) * D;
      skin.quad(at(p, u), at(p, v), at(q, v), at(q, u), at(np, u), at(np, v), at(nq, v), at(nq, u));
    }
  }
  if (a1 - a0 < 359.9)
    for (const [a, s] of [
      [a0 * D, 1],
      [a1 * D, -1],
    ]) {
      const nn: V3 = [Math.sin(a) * s, -Math.cos(a) * s, 0];
      for (const [x, y, z] of triangles(prof, [])) cap.tri(at(x, a), at(y, a), at(z, a), nn);
    }
  return { skin, cap };
}
export const tube = (r0: number, r1: number, z0: number, z1: number): P2[] => [
  [r0, z0],
  [r1, z0],
  [r1, z1],
  [r0, z1],
];
/** レンズの輪郭。r は半径、e は縁の厚み、front・back は面のふくらみ（負ならへこむ） */
export function glass(r: number, z: number, e: number, front: number, back: number, n = 14): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const q = (r * i) / n;
    out.push([q, z - e / 2 - back * (1 - (q / r) ** 2)]);
  }
  for (let i = n; i >= 0; i--) {
    const q = (r * i) / n;
    out.push([q, z + e / 2 + front * (1 - (q / r) ** 2)]);
  }
  return out;
}
