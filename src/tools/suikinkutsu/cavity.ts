/**
 * かめの中の空気の固有振動。水面・壁・天井に囲まれた軸対称の空間を三角形に分け、軸に対称な振動だけを求める。
 * 水滴が落ちる所と音の出る穴はどちらも軸の上にあるので、軸に対称でない振動は鳴らないとみなす
 */
import { tql } from './eigen';
import { type Mesh, mesh, type Wall } from './mesh';

export interface Modes {
  mesh: Mesh;
  /** 周波数 [Hz] */
  f: Float64Array;
  /** 減衰の速さ [1/s]（振幅が 1/e になる時間の逆数） */
  d: Float64Array;
  /** 固有の形。モードごとに節点の数だけ並べる。体積での 2 乗の積分を 1 にそろえる */
  phi: Float32Array;
  n: number;
}
export const C0 = 340;

/**
 * 壁で失う量。余韻の長さの実測（岩瀬 2000 の図 4、内径 60 cm の水琴窟: 1〜2 kHz で約 1.7 秒、4 kHz で約 1.2 秒、
 * 8 kHz で約 1.0 秒）に合うように決めた
 */
const loss = (f: number): number => (0.0021 * (0.205 + 0.314 * Math.sqrt(f / 1000))) / 0.588;

export function modes(w: Wall, fmax: number, h: number): Modes {
  const m = mesh(w, h),
    { nu, nv, r, z } = m,
    n = nu * nv,
    bw = nu + 1,
    W = bw + 1,
    K = new Float64Array(n * W),
    M = new Float64Array(n);
  /* 三角形ごとの硬さと重さ */
  const tri = (a: number, b: number, c: number): void => {
    const x1 = r[a],
      x2 = r[b],
      x3 = r[c],
      y1 = z[a],
      y2 = z[b],
      y3 = z[c],
      A2 = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1);
    if (Math.abs(A2) < 1e-14) return;
    const A = Math.abs(A2) / 2,
      rc = (x1 + x2 + x3) / 3,
      bx = [y2 - y3, y3 - y1, y1 - y2],
      by = [x3 - x2, x1 - x3, x2 - x1],
      id = [a, b, c],
      rr = [x1, x2, x3],
      k = rc / (4 * A);
    for (let i = 0; i < 3; i++) {
      M[id[i]] += (A * (rc * 3 + rr[i])) / 12;
      for (let j = 0; j <= i; j++) {
        const p = Math.max(id[i], id[j]),
          q = Math.min(id[i], id[j]);
        K[p * W + (p - q)] += k * (bx[i] * bx[j] + by[i] * by[j]);
      }
    }
  };
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i,
        b = a + 1,
        c = a + nu,
        d = c + 1;
      if ((i + j) & 1) {
        tri(a, b, c);
        tri(b, d, c);
      } else {
        tri(a, b, d);
        tri(a, d, c);
      }
    }
  const s = new Float64Array(n);
  for (let i = 0; i < n; i++) s[i] = 1 / Math.sqrt(M[i]);
  const eps = 400;
  /* M^-1/2 K M^-1/2 + ε を下三角に分ける（コレスキー） */
  const L = new Float64Array(n * W);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - bw);
    for (let j = lo; j <= i; j++) {
      let v = K[i * W + (i - j)] * s[i] * s[j];
      if (i === j) v += eps;
      const kl = Math.max(lo, j - bw);
      for (let k = kl; k < j; k++) v -= L[i * W + (i - k)] * L[j * W + (j - k)];
      L[i * W + (i - j)] = i === j ? Math.sqrt(v) : v / L[j * W];
    }
  }
  const solve = (x: Float64Array): void => {
    for (let i = 0; i < n; i++) {
      let v = x[i];
      for (let k = Math.max(0, i - bw); k < i; k++) v -= L[i * W + (i - k)] * x[k];
      x[i] = v / L[i * W];
    }
    for (let i = n - 1; i >= 0; i--) {
      const v = x[i] / L[i * W];
      x[i] = v;
      for (let k = Math.max(0, i - bw); k < i; k++) x[k] -= L[i * W + (i - k)] * v;
    }
  };
  /* ランチョス法。水滴の落ちる所から始めると、そこで鳴る振動がもれなく出る */
  const km = (2 * Math.PI * fmax) / C0;
  let area = 0;
  for (let j = 0; j < nv - 1; j++)
    area +=
      ((r[j * nu + nu - 1] + r[(j + 1) * nu + nu - 1]) / 2) * Math.abs(z[(j + 1) * nu + nu - 1] - z[j * nu + nu - 1]);
  const want = Math.ceil((area * km * km) / (4 * Math.PI)) + 12,
    steps = Math.min(n - 1, Math.round(want * 2.6) + 24),
    Q = new Float64Array((steps + 1) * n),
    al = new Float64Array(steps),
    be = new Float64Array(steps);
  let g = 0;
  for (let i = 0; i < n; i++) {
    Q[i] = (i === 0 ? 1 : 0) + 1e-3 * Math.sin(i * 12.9898);
    g += Q[i] * Q[i];
  }
  g = Math.sqrt(g);
  for (let i = 0; i < n; i++) Q[i] /= g;
  let kk = steps;
  const v = new Float64Array(n);
  for (let k = 0; k < steps; k++) {
    const o = k * n;
    v.set(Q.subarray(o, o + n));
    solve(v);
    for (let t = 0; t < 2; t++)
      for (let q = k; q >= 0; q--) {
        const qo = q * n;
        let c = 0;
        for (let i = 0; i < n; i++) c += v[i] * Q[qo + i];
        if (q === k) al[k] += c;
        for (let i = 0; i < n; i++) v[i] -= c * Q[qo + i];
      }
    let b = 0;
    for (let i = 0; i < n; i++) b += v[i] * v[i];
    b = Math.sqrt(b);
    be[k] = b;
    if (b < 1e-14) {
      kk = k + 1;
      break;
    }
    for (let i = 0; i < n; i++) Q[o + n + i] = v[i] / b;
  }
  const T = new Float64Array(kk * kk);
  for (let i = 0; i < kk; i++) T[i * kk + i] = 1;
  const last = be[kk - 1],
    d = al.slice(0, kk);
  tql(d, be.slice(0, kk), T, kk);
  const pick: { f: number; i: number }[] = [];
  for (let i = 0; i < kk; i++) {
    /* 収束していないものは捨てる */
    if (Math.abs(last * T[i * kk + kk - 1]) > 1e-4 * Math.abs(d[i])) continue;
    const lam = 1 / d[i] - eps;
    if (lam < 10) continue;
    const k0 = Math.sqrt(lam),
      /* 三角形の大きさによる周波数のずれを直す */
      f = ((k0 * C0) / (2 * Math.PI)) * (1 + (k0 * h) ** 2 / 24);
    if (f <= fmax) pick.push({ f, i });
  }
  pick.sort((a, b) => a.f - b.f);
  const N = pick.length,
    out: Modes = { mesh: m, f: new Float64Array(N), d: new Float64Array(N), phi: new Float32Array(N * n), n: N };
  pick.forEach(({ f, i }, q) => {
    out.f[q] = f;
    const x = new Float64Array(n);
    for (let k = 0; k < kk; k++) {
      const c = T[i * kk + k];
      if (Math.abs(c) < 1e-12) continue;
      for (let j = 0; j < n; j++) x[j] += c * Q[k * n + j];
    }
    const sg = x[0] < 0 ? -1 : 1,
      nm = sg / Math.sqrt(2 * Math.PI);
    for (let j = 0; j < n; j++) out.phi[q * n + j] = x[j] * s[j] * nm;
    /* 縁での強さの積分から、壁で失う速さを出す */
    let edge = 0;
    const seg = (a: number, b: number, k: number): void => {
      const pa = out.phi[q * n + a],
        pb = out.phi[q * n + b];
      edge += k * Math.PI * (pa * pa * r[a] + pb * pb * r[b]) * Math.hypot(r[a] - r[b], z[a] - z[b]);
    };
    for (let j = 0; j < nv - 1; j++) seg(j * nu + nu - 1, (j + 1) * nu + nu - 1, 1);
    for (let j = 0; j < nu - 1; j++) {
      seg((nv - 1) * nu + j, (nv - 1) * nu + j + 1, 1);
      seg(j, j + 1, 0.35);
    }
    out.d[q] = (C0 / 2) * loss(f) * edge;
  });
  return out;
}
/** 水面の中央と、天井の穴での強さの積。これが大きい振動ほどよく鳴る */
export function gain(m: Modes, q: number): number {
  const { nu, nv } = m.mesh,
    n = nu * nv;
  return m.phi[q * n] * m.phi[q * n + (nv - 1) * nu];
}
