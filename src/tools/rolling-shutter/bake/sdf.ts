/** 距離の式で決めた形（内側が負）と、その表面を三角形にする道具（サーフェスネット） */
export type Sdf = (x: number, y: number, z: number) => number;
type P3 = readonly [number, number, number];
/** 長さ。Math.hypot は遅く、1 つの形で何十万回も呼ぶので使わない */
const len = (x: number, y: number, z = 0): number => Math.sqrt(x * x + y * y + z * z);

export const sBall =
  (c: P3, r: number): Sdf =>
  (x, y, z) =>
    len(x - c[0], y - c[1], z - c[2]) - r;
/** 楕円体（距離は近似） */
export const sEll =
  (c: P3, r: P3): Sdf =>
  (x, y, z) => {
    const a = (x - c[0]) / r[0];
    const b = (y - c[1]) / r[1];
    const d = (z - c[2]) / r[2];
    const k0 = len(a, b, d);
    const k1 = len(a / r[0], b / r[1], d / r[2]);
    return k0 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
/** 太さが両端で変わる丸い棒 */
export const sCap = (a: P3, b: P3, r0: number, r1 = r0): Sdf => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9;
  return (x, y, z) => {
    const p = [x - a[0], y - a[1], z - a[2]];
    const h = Math.min(1, Math.max(0, (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / l));
    return len(p[0] - h * d[0], p[1] - h * d[1], p[2] - h * d[2]) - (r0 + (r1 - r0) * h);
  };
};
export const sBox = (c: P3, s: P3, r = 0): Sdf => {
  const h = [s[0] / 2 - r, s[1] / 2 - r, s[2] / 2 - r];
  return (x, y, z) => {
    const a = Math.abs(x - c[0]) - h[0];
    const b = Math.abs(y - c[1]) - h[1];
    const d = Math.abs(z - c[2]) - h[2];
    return len(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(0, Math.max(a, b, d)) - r;
  };
};
/** なめらかな和（k はつなぎ目の丸み） */
export const sU =
  (k: number, ...f: readonly Sdf[]): Sdf =>
  (x, y, z) => {
    let d = f[0](x, y, z);
    for (let i = 1; i < f.length; i++) {
      const e = f[i](x, y, z);
      if (k <= 0) d = Math.min(d, e);
      else {
        const h = Math.max(k - Math.abs(d - e), 0) / k;
        d = Math.min(d, e) - (h * h * k) / 4;
      }
    }
    return d;
  };
/** a から b をくり抜く */
export const sCut =
  (k: number, a: Sdf, ...bs: readonly Sdf[]): Sdf =>
  (x, y, z) => {
    let d = a(x, y, z);
    for (const b of bs) {
      const e = -b(x, y, z);
      const h = k > 0 ? Math.max(k - Math.abs(d - e), 0) / k : 0;
      d = Math.max(d, e) + (h * h * k) / 4;
    }
    return d;
  };
export const sAnd =
  (k: number, ...f: readonly Sdf[]): Sdf =>
  (x, y, z) => {
    let d = f[0](x, y, z);
    for (let i = 1; i < f.length; i++) {
      const e = f[i](x, y, z);
      const h = k > 0 ? Math.max(k - Math.abs(d - e), 0) / k : 0;
      d = Math.max(d, e) + (h * h * k) / 4;
    }
    return d;
  };
/** x と y だけで決まる式。奥行き z だけを変えて続けて呼ばれるので、直前の答えを使い回す */
export const xy = (f: (x: number, y: number) => number): ((x: number, y: number) => number) => {
  let a = Number.NaN;
  let b = Number.NaN;
  let v = 0;
  return (x, y) => {
    if (x !== a || y !== b) {
      a = x;
      b = y;
      v = f(x, y);
    }
    return v;
  };
};
/** xy 平面の多角形（反時計回り）までの距離 */
export const poly2 = (Q: readonly (readonly [number, number])[]): ((x: number, y: number) => number) => {
  // 同じ点が続くと辺の長さが 0 になるので除く
  const P = Q.filter((p, i) => {
    const o = Q[(i + Q.length - 1) % Q.length];
    return len(p[0] - o[0], p[1] - o[1]) > 1e-9;
  });
  const n = P.length;
  // 辺ごとに、始点と、前の点への向き・長さの 2 乗の逆数
  const E = new Float64Array(n * 5);
  P.forEach(([x, y], i) => {
    const [px, py] = P[(i + n - 1) % n];
    E.set([x, y, px - x, py - y, 1 / ((px - x) ** 2 + (py - y) ** 2)], i * 5);
  });
  return xy((x, y) => {
    let d = Infinity;
    let s = 1;
    for (let o = 0; o < E.length; o += 5) {
      const ex = E[o + 2];
      const ey = E[o + 3];
      const wx = x - E[o];
      const wy = y - E[o + 1];
      const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) * E[o + 4]));
      const bx = wx - ex * t;
      const by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      const a = wy >= 0;
      const b = wy < ey;
      const c = ex * wy > ey * wx;
      if (a === b && b === c) s = -s;
    }
    return s * Math.sqrt(d);
  });
};

export interface Poly {
  pos: Float32Array;
  nrm: Float32Array;
  idx: Uint32Array;
}
/** 間隔 h の格子で表面を張る。表面から遠い塊は飛ばす */
export function polygonize(f: Sdf, lo: P3, hi: P3, h: number): Poly {
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / h) + 1);
  const [nx, ny, nz] = n;
  const D = new Float32Array(nx * ny * nz).fill(1e3);
  // 表面から遠い塊は、中心の値だけで済ませる。近い塊は小さく分けて、もう一度見る
  const fill = (i: number, j: number, k: number, b: number): void => {
    const c = f(lo[0] + (i + b / 2) * h, lo[1] + (j + b / 2) * h, lo[2] + (k + b / 2) * h);
    const far = Math.abs(c) > b * h * 1.215;
    if (!far && b > 2) {
      const q = b / 2;
      for (let z = k; z < Math.min(nz, k + b); z += q)
        for (let y = j; y < Math.min(ny, j + b); y += q)
          for (let x = i; x < Math.min(nx, i + b); x += q) fill(x, y, z, q);
      return;
    }
    for (let x = i; x < Math.min(nx, i + b); x++)
      for (let y = j; y < Math.min(ny, j + b); y++)
        for (let z = k; z < Math.min(nz, k + b); z++)
          D[x + nx * (y + ny * z)] = far ? c : f(lo[0] + x * h, lo[1] + y * h, lo[2] + z * h);
  };
  const B = 8;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) fill(i, j, k, B);
  const id = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const at = (x: number, y: number, z: number) => D[x + nx * (y + ny * z)];
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        let m = 0;
        for (let c = 0; c < 8; c++) if (at(x + (c & 1), y + ((c >> 1) & 1), z + (c >> 2)) < 0) m++;
        if (m === 0 || m === 8) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let k = 0;
        for (let a = 0; a < 8; a++)
          for (const e of [1, 2, 4]) {
            if (a & e) continue;
            const b = a | e;
            const da = at(x + (a & 1), y + ((a >> 1) & 1), z + (a >> 2));
            const db = at(x + (b & 1), y + ((b >> 1) & 1), z + (b >> 2));
            if (da < 0 === db < 0) continue;
            const t = da / (da - db);
            sx += (a & 1) + (e === 1 ? t : 0);
            sy += ((a >> 1) & 1) + (e === 2 ? t : 0);
            sz += (a >> 2) + (e === 4 ? t : 0);
            k++;
          }
        id[x + nx * (y + ny * z)] = pos.length / 3;
        pos.push(lo[0] + (x + sx / k) * h, lo[1] + (y + sy / k) * h, lo[2] + (z + sz / k) * h);
      }
  const nrm = new Float32Array(pos.length);
  const e = h * 0.35;
  for (let i = 0; i < pos.length; i += 3) {
    let [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
    const grad = (): [number, number, number, number] => {
      const gx = f(x + e, y, z) - f(x - e, y, z);
      const gy = f(x, y + e, z) - f(x, y - e, z);
      const gz = f(x, y, z + e) - f(x, y, z - e);
      return [gx, gy, gz, len(gx, gy, gz) || 1];
    };
    let [gx, gy, gz, l] = grad();
    // 表面へ寄せて、格子の段をなくす
    const d = Math.max(-h, Math.min(h, (f(x, y, z) * 2 * e) / l));
    x -= (d * gx) / l;
    y -= (d * gy) / l;
    z -= (d * gz) / l;
    [gx, gy, gz, l] = grad();
    pos[i] = x;
    pos[i + 1] = y;
    pos[i + 2] = z;
    nrm[i] = gx / l;
    nrm[i + 1] = gy / l;
    nrm[i + 2] = gz / l;
  }
  const idx: number[] = [];
  const v = (x: number, y: number, z: number) => id[x + nx * (y + ny * z)];
  for (let z = 1; z < nz - 1; z++)
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        const s = at(x, y, z) < 0;
        const q = (a: number, b: number, c: number, d: number, t: boolean) => {
          if (a < 0 || b < 0 || c < 0 || d < 0) return;
          if (t) idx.push(a, b, c, a, c, d);
          else idx.push(a, c, b, a, d, c);
        };
        if (s !== at(x + 1, y, z) < 0) q(v(x, y - 1, z - 1), v(x, y, z - 1), v(x, y, z), v(x, y - 1, z), s);
        if (s !== at(x, y + 1, z) < 0) q(v(x - 1, y, z - 1), v(x - 1, y, z), v(x, y, z), v(x, y, z - 1), s);
        if (s !== at(x, y, z + 1) < 0) q(v(x - 1, y - 1, z), v(x, y - 1, z), v(x, y, z), v(x - 1, y, z), s);
      }
  return { pos: new Float32Array(pos), nrm, idx: new Uint32Array(idx) };
}
/** z に沿って断面（中心の y・半分の幅・半分の高さ・角ばり）が変わる胴。S は [z, y, 幅, 高さ, 角ばり] を z の大きい順に */
export function sHull(S: readonly (readonly number[])[]): Sdf {
  let at = Number.NaN;
  let [cy, w, h, e] = [0, 1, 1, 2];
  const section = (z: number): void => {
    at = z;
    let i = 0;
    while (i < S.length - 2 && z < S[i + 1][0]) i++;
    const a = S[i];
    const b = S[i + 1];
    const p = S[Math.max(0, i - 1)];
    const n = S[Math.min(S.length - 1, i + 2)];
    const L = a[0] - b[0];
    const t = Math.min(1, Math.max(0, (a[0] - z) / L));
    const u = 1 - t;
    // 断面の間を、傾きがつながる 3 次式で補う（継ぎ目が光の筋に出ないように）
    const sl = (k: number, g: readonly number[], h: readonly number[]) => (h[k] - g[k]) / Math.max(1e-6, g[0] - h[0]);
    const hm = (x: number, y: number) => (x * y <= 0 ? 0 : (2 * x * y) / (x + y));
    const v = (k: number) => {
      const s = sl(k, a, b);
      const m0 = (i === 0 ? s : hm(sl(k, p, a), s)) * L;
      const m1 = (i === S.length - 2 ? s : hm(s, sl(k, b, n))) * L;
      return a[k] * (1 + 2 * t) * u * u + m0 * t * u * u + b[k] * t * t * (3 - 2 * t) - m1 * t * t * u;
    };
    cy = v(1);
    w = v(2);
    h = v(3);
    e = v(4);
  };
  const [z0, z1] = [S[S.length - 1][0], S[0][0]];
  return (x, y, z) => {
    if (z !== at) section(z);
    const q = (Math.abs(x / w) ** e + Math.abs((y - cy) / h) ** e) ** (1 / e);
    const d = (q - 1) * Math.min(w, h);
    return Math.max(d * 0.85, z - z1, z0 - z);
  };
}
