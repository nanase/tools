import { P, pl, r1, TAU } from '../draw';

export const loop = 4;

/* 面の並び [曲率半径, 次の面までの間隔, 次の媒質の屈折率, 半径] mm。ページのダブルガウス（焦点距離 100 mm 相当） */
const S: [number, number, number, number][] = [
  [58.95, 7.52, 1.67, 25],
  [169.66, 0.24, 1, 25],
  [38.55, 8.05, 1.67, 22.6],
  [81.54, 6.55, 1.699, 22.6],
  [25.5, 20.41, 1, 17.4],
  [-28.99, 2.36, 1.603, 17],
  [81.54, 12.13, 1.658, 19.6],
  [-40.77, 0.38, 1, 19.6],
  [874.13, 6.44, 1.717, 19.6],
  [-79.46, 72.2, 1, 19.6],
];
const K = 0.62,
  X0 = 21,
  CY = 25,
  Z = S.map((_, i) => S.slice(0, i).reduce((z, s) => z + s[1], 0));
const X = (z: number): number => X0 + z * K,
  STOP = X(Z[4] + 11.41),
  SENS = X(Z[9] + 72.2);

const sag = (R: number, h: number): number => R - Math.sign(R) * Math.sqrt(R * R - h * h);
/** 前の面 i と後ろの面 j ではさんだガラス 1 枚の輪郭 */
const glass = (i: number, j: number): string => {
  const [R, , , h] = S[i],
    [Q, , , g] = S[j],
    arc = (r: number, y: number, dn: boolean, z: number, u: number): string =>
      `A${r1(Math.abs(r) * K)} ${r1(Math.abs(r) * K)} 0 0 ${r > 0 === dn ? 0 : 1} ${r1(X(z + sag(r, u)))} ${r1(CY + y * K)}`;
  return (
    `M${r1(X(Z[i] + sag(R, h)))} ${r1(CY - h * K)}${arc(R, h, true, Z[i], h)}` +
    `L${r1(X(Z[j] + sag(Q, g)))} ${r1(CY + g * K)}${arc(Q, -g, false, Z[j], g)}Z`
  );
};
const GLASS = [0, 2, 3, 5, 6, 8].map((i) => glass(i, i + 1)).join('');

/** 光軸に平行な光線（高さ h mm）の折れ線をスネルの法則で追う */
const trace = (h: number): [number, number][] => {
  const p: [number, number][] = [[4, CY - h * K]];
  let z = -20,
    y = h,
    dz = 1,
    dy = 0,
    n = 1;
  S.forEach(([R, , m], i) => {
    const c = Z[i] + R,
      b = (z - c) * dz + y * dy,
      q = Math.sqrt(b * b - ((z - c) ** 2 + y * y - R * R)),
      s = -b - Math.sign(R) * q;
    z += dz * s;
    y += dy * s;
    const nz = (z - c) / -R,
      ny = y / -R,
      ci = -(dz * nz + dy * ny),
      e = n / m,
      a = ci < 0 ? -1 : 1,
      ct = Math.sqrt(1 - e * e * (1 - ci * ci)),
      f = e * Math.abs(ci) - ct;
    dz = e * dz + f * nz * a;
    dy = e * dy + f * ny * a;
    n = m;
    p.push([X(z), CY - y * K]);
  });
  const L = (Z[9] + 72.2 - z) / dz;
  p.push([SENS, CY - (y + dy * L) * K]);
  return p;
};

/* カメラとレンズの断面: 光が 6 枚のレンズで曲がってセンサに集まる。絞りが閉じると光の束が細くなる */
export function art(t: number): string {
  const h = 15 + 7 * Math.cos((TAU * t) / loop),
    up = trace(h),
    dn = trace(-h),
    /* 絞りの羽根の先は、光の束の縁に合わせる */
    k = (STOP - up[5][0]) / (up[6][0] - up[5][0]),
    ap = CY - (up[5][1] + (up[6][1] - up[5][1]) * k) + 0.8;
  return (
    P('hd', 'M83 9H88L91 4H101L104 9H113V44H83Z') +
    P('fa', `${pl([...up, ...dn.slice().reverse()])}Z`, ' opacity=".22"') +
    P('fb', GLASS, ' opacity=".28"') +
    P('b', GLASS) +
    P('a', pl(up) + pl(dn)) +
    P('c', `M83 12H78L74 7H17V10M83 38H78L74 43H17V40`) +
    P('c', 'M83 14V9H88L91 4H101L104 9H113V44H83V36') +
    P('c w', `M${r1(STOP)} 8V${r1(CY - ap)}M${r1(STOP)} 42V${r1(CY + ap)}`) +
    P('c w', `M${r1(SENS + 1)} 14V36`)
  );
}
