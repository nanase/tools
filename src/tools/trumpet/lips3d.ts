/**
 * 唇とマウスピースの断面の図の、切り口より奥の半分の立体（DOM に依存しない）。座標は断面の図（MP_VIEW）と同じで、
 * 切り口が z = 0、奥が負。奥行きは斜めにずらして写すので、切り口は SVG の断面とそのまま重なる
 */
import { airAt, curve } from './brass';
import { type Geo, MAT, Mesh, type Ring, unit, type V3 } from './mesh';
import { LIP_FACE, MP_VIEW, mpIn, OUT, RIM } from './shapes';

const S = MP_VIEW.sc,
  X = (z: number) => MP_VIEW.x0 + S * z,
  Y = MP_VIEW.y0;
const at = (T: readonly (readonly [number, number])[], z: number) => {
  for (let i = 1; i < T.length; i++)
    if (z <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (z - T[i - 1][0])) / (T[i][0] - T[i - 1][0] || 1);
  return T[T.length - 1][1];
};

/** マウスピース・受け口・奥の唇の面 */
export function lipsMesh(): Geo {
  const M = new Mesh([0, 0, 1]),
    outer = [...RIM.slice(2), ...OUT],
    H = Math.PI / 2,
    /* マウスピースの端から 152/1.73 mm までが、要素 0 の 0〜0.261 */
    air = (z: number) => airAt(0, Math.min(1, (z / 88) * 0.261)),
    ring = (z: number, r: number, ri: number): Ring => ({ p: [X(z), Y, 0], r: r * S, ri: ri * S, open: H, a: air(z) });
  const zs = [...new Set([...outer.map((q) => q[0]), 6, 7, 8, 9, 14.4, 17, 34, 42, 50, 58])].sort((a, b) => a - b);
  /* 縁の丸み（内側の縁から外へ） */
  M.lathe(
    [X(0), Y, 0],
    [1, 0, 0],
    RIM.map(([z, r]) => [z * S, r * S] as const),
    MAT.silver,
    0,
    72,
  );
  M.tube(
    zs.map((z) => ring(z, at(outer, z), z < 0.5 ? 9.5 - 2.8 * z : Math.min(mpIn(z), at(outer, z) - 0.1))),
    { mat: MAT.silver, cut: MAT.cutSilver, seg: 56 },
  );
  /* 受け口とリードパイプ */
  const rc = [64, 64.3, 65, 72, 80, 87.6, 88.4, 92, 98, 100];
  M.tube(
    rc.map((z) => ring(z, z < 64.2 ? 6.8 : 7.2, z < 87 ? at(outer, z) + 0.02 : z < 88 ? 4.24 : 4.45)),
    { mat: MAT.brass, seg: 56 },
  );
  M.lathe(
    [X(64), Y, 0],
    [1, 0, 0],
    [
      [-3, 6.0 * S],
      [-3, 7.3 * S],
      [-1, 7.9 * S],
      [12, 7.9 * S],
      [14, 7.3 * S],
      [14, 7.0 * S],
    ],
    MAT.brass,
    0,
    56,
  );
  /* 奥の唇: 断面の輪郭を顔の丸みに沿って奥へ回し、カップの縁の円の中で止める */
  const R = 36 * S,
    CUP = 8.6 * S,
    N = 22,
    face = curve(LIP_FACE, 4);
  for (const sg of [1, -1])
    M.grid(
      Array.from({ length: N + 1 }, (_, i) =>
        face.map(([z, r, a0], j) => {
          const a = face[Math.max(0, j - 1)],
            b = face[Math.min(face.length - 1, j + 1)],
            l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
            /* 輪郭の外向き（カップの側） */
            nx = (b[1] - a[1]) / l,
            ny = -(b[0] - a[0]) / l,
            q = R + z * S,
            th = (Math.asin(Math.sqrt(Math.max(0, CUP * CUP - r * r * S * S)) / q) * i) / N;
          return {
            p: [X(0) - R + q * Math.cos(th), Y - sg * r * S, -q * Math.sin(th)] as V3,
            n: unit([nx * Math.cos(th), -sg * ny, -nx * Math.sin(th)]),
            a: a0,
          };
        }),
      ),
      MAT.lip,
    );
  /* 切り口より手前は描かない */
  return M.build((z) => z <= 0.01);
}
