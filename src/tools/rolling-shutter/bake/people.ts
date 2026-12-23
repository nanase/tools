/** 人の形。顔は描き込まない */
import { type Mat, type Mesh, mat, type V3 } from './mesh';
import { type Sdf, sCap, sEll, sU } from './sdf';

/** 点を順につなぐ手足。r は点ごとの半径 */
export const chain = (P: readonly V3[], r: readonly number[], k = 0.03): Sdf =>
  sU(k, ...P.slice(1).map((p, i) => sCap(P[i], p, r[i], r[i + 1])));

/** 点の並びを囲む箱に張る */
export function skin(
  M: Mesh,
  f: Sdf,
  P: readonly V3[],
  pad: number,
  h: number,
  m: Mat,
  paint: readonly (readonly [(p: V3) => number, Mat])[] = [],
): void {
  const lo = [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k])) - pad) as unknown as V3;
  const hi = [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k])) + pad) as unknown as V3;
  M.sdf(f, lo, hi, h, m, paint);
}
export const SKIN_TONE = '#d9a27c';
/** 頭（髪だけ）。c は頭の中心、f は顔の向き（x の符号） */
export function head(M: Mesh, c: V3, f: V3, hair = '#33251d'): void {
  const sk = mat(SKIN_TONE, 0.55);
  const [x, y, z] = c;
  skin(
    M,
    sU(
      0.04,
      sEll([x, y + 0.012, z], [0.088, 0.105, 0.078]),
      sEll([x + f[0] * 0.03, y - 0.06, z + f[2] * 0.03], [0.055, 0.06, 0.052]),
      sEll([x + f[0] * 0.092, y - 0.012, z + f[2] * 0.085], [0.016, 0.022, 0.014]),
    ),
    [c],
    0.17,
    0.013,
    sk,
  );
  skin(M, sEll([x - f[0] * 0.022, y + 0.035, z - f[2] * 0.022], [0.1, 0.1, 0.09]), [c], 0.17, 0.014, mat(hair, 0.45), [
    [(p) => (p[0] - x) * f[0] + (p[2] - z) * f[2] - 0.045 + (p[1] - y) * 0.35, sk],
  ]);
}
