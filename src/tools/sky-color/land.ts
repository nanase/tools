/** 地形の網（目のまわりの極座標）。景色のための作りもので、実在の場所ではない */
const fract = (x: number): number => x - Math.floor(x);
const hash = (x: number, y: number): number => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function noise(x: number, y: number): number {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * f * (f * (6 * f - 15) + 10),
    v = g * g * g * (g * (6 * g - 15) + 10);
  return (
    (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  );
}
/** 尾根のとがった山 */
function ridge(x: number, y: number, oct: number): number {
  let s = 0,
    a = 0.5,
    w = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(2 * noise(x, y) - 1);
    n = n * n * w;
    w = Math.min(1, Math.max(0, n * 2));
    s += n * a;
    a *= 0.5;
    const X = 1.6 * x - 1.2 * y + 7.3;
    y = 1.2 * x + 1.6 * y + 3.1;
    x = X;
  }
  return s;
}
const sm = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 高さ [km]。x は右、z は前 [km]。太陽の沈む向き（+z）は海をあける */
export function height(x: number, z: number, mars: boolean): number {
  const d = Math.hypot(x, z),
    az = Math.atan2(x, z) + 0.06 * (noise(d * 0.2, 3) - 0.5) * 6;
  if (mars) {
    const far = sm(9, 30, d) * (0.35 + 0.65 * sm(0.12, 0.5, Math.abs(az)));
    return (
      0.006 * (noise(x * 2.2, z * 2.2) - 0.5) +
      0.0035 * Math.max(0, noise(x * 31, z * 31) - 0.72) * 3 * sm(3, 0.5, d) +
      0.05 * (noise(x * 0.35, z * 0.35) - 0.5) * sm(0.3, 3, d) +
      far * 0.75 * ridge(x * 0.045 + 5, z * 0.045 + 1, 6) * sm(420, 60, d)
    );
  }
  const coast = sm(0.2, 0.62, Math.abs(az + 0.05)) * sm(5.5, 15, d),
    base = coast * sm(300, 90, d);
  const m =
    base *
      (3.7 * ridge(x * 0.085 + 2.3, z * 0.085 + 8.1, 9) ** 1.25 * (0.55 + 0.9 * noise(x * 0.03 + 4, z * 0.03)) +
        0.1 * noise(x * 1.7, z * 1.7)) -
    0.06;
  return Math.max(0, m);
}
export const NAZ = 1800,
  NR = 190;
export interface Land {
  v: Float32Array;
  idx: Uint32Array;
  sector: number;
}
export const SECT = 36;
export function land(R: number, mars: boolean): Land {
  const v = new Float32Array((NAZ + 1) * NR * 8),
    rad = (j: number): number => 0.1 * (900 / 0.1) ** ((j / (NR - 1)) ** 0.8),
    hs = new Float32Array((NAZ + 1) * NR);
  for (let j = 0; j < NR; j++)
    for (let i = 0; i <= NAZ; i++) {
      const a = ((i % NAZ) / NAZ) * 2 * Math.PI,
        d = rad(j);
      hs[j * (NAZ + 1) + i] = height(d * Math.sin(a), d * Math.cos(a), mars);
    }
  for (let j = 0; j < NR; j++)
    for (let i = 0; i <= NAZ; i++) {
      const a = ((i % NAZ) / NAZ) * 2 * Math.PI,
        d = rad(j),
        s = Math.sin(a),
        c = Math.cos(a),
        k = j * (NAZ + 1) + i,
        h = hs[k],
        q = 8 * k,
        t = d / R,
        j0 = Math.max(0, j - 1),
        j1 = Math.min(NR - 1, j + 1),
        gr = (hs[j1 * (NAZ + 1) + i] - hs[j0 * (NAZ + 1) + i]) / (rad(j1) - rad(j0)),
        ga =
          (hs[j * (NAZ + 1) + ((i + 1) % NAZ)] - hs[j * (NAZ + 1) + ((i + NAZ - 1) % NAZ)]) /
          (((4 * Math.PI) / NAZ) * d);
      const nx = -(gr * s + ga * c),
        nz = -(gr * c - ga * s),
        l = Math.hypot(nx, 1, nz);
      v[q] = (R + h) * Math.sin(t) * s;
      v[q + 1] = (R + h) * Math.cos(t) - R;
      v[q + 2] = (R + h) * Math.sin(t) * c;
      v[q + 3] = nx / l;
      v[q + 4] = 1 / l;
      v[q + 5] = nz / l;
      v[q + 6] = d * s;
      v[q + 7] = d * c;
    }
  const idx = new Uint32Array(NAZ * (NR - 1) * 6),
    per = NAZ / SECT;
  let n = 0;
  for (let s = 0; s < SECT; s++)
    for (let j = NR - 2; j >= 0; j--)
      for (let i = s * per; i < (s + 1) * per; i++) {
        const a = j * (NAZ + 1) + i,
          b = a + NAZ + 1;
        idx[n++] = a;
        idx[n++] = b;
        idx[n++] = a + 1;
        idx[n++] = a + 1;
        idx[n++] = b;
        idx[n++] = b + 1;
      }
  return { v, idx, sector: per * (NR - 1) * 6 };
}
