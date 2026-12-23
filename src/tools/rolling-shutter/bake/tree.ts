/** 木 */
import { add, cross, type Mat, type Mesh, mat, mul, norm, type V3 } from './mesh';

/** 葉のかたまりを重ねた木。leaves があれば、かたまりの表面に葉をまく */
export function tree(
  M: Mesh,
  R: () => number,
  x: number,
  y: number,
  z: number,
  s: number,
  tone = '#3f5c2c',
  leaves = 260,
): void {
  const core = mat(tone, 0.95);
  const k = 0.62;
  const inner: Mat = leaves ? { ...core, c: [core.c[0] * k, core.c[1] * k, core.c[2] * k] } : core;
  M.cyl([x, y, z], [x, y + s * 0.55, z], s * 0.035, mat('#5a4a3a', 0.9), s * 0.02, 8);
  const n = leaves ? 13 : 9;
  for (let i = 0; i < n; i++) {
    const a = R() * 7;
    const h = R();
    const q = 0.34 * Math.sqrt(R()) * (1.1 - 0.6 * h);
    const c: V3 = [x + s * q * Math.cos(a), y + s * (0.38 + 0.5 * h), z + s * q * Math.sin(a)];
    const r = s * (0.16 + 0.1 * R()) * (1.15 - 0.4 * h);
    M.ball(c, r * (leaves ? 0.9 : 1.15), inner, leaves ? 12 : 26);
    for (let j = 0; j < leaves / n; j++) {
      const v = 2 * R() - 1;
      const f = 2 * Math.PI * R();
      const w = Math.sqrt(1 - v * v);
      const d: V3 = [w * Math.cos(f), v, w * Math.sin(f)];
      const o = add(c, mul(d, r * (0.86 + 0.26 * R())));
      const e: V3 = norm([R() - 0.5, R() - 0.5, R() - 0.5]);
      const t = norm(cross(d, e));
      const u = norm(add(cross(d, t), mul(d, 0.7 * (R() - 0.5))));
      const l = Math.max(s * 0.034, 0.05) * (0.7 + 0.7 * R()) * Math.sqrt(260 / leaves);
      const g = 0.75 + 0.7 * R();
      const m: Mat = { ...core, c: [core.c[0] * g * (0.9 + 0.3 * R()), core.c[1] * g, core.c[2] * g] };
      const P = [add(o, mul(t, l)), add(o, mul(u, l)), add(o, mul(t, -l)), add(o, mul(u, -l))];
      for (const i2 of [0, 1, 2, 0, 2, 3]) M.vert(P[i2], d, m);
    }
  }
}
