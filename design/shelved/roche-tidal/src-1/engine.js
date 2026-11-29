// 自己重力のある瓦礫の塊（球の粒子）を惑星のまわりで計算する。単位は G = 1・惑星の質量 1・惑星の半径 1
// 粒子どうしは重力（Plummer の軟化）とばね・ダッシュポットの接触で押し合う。3 次元で解き、上から見て描く
const RO = (() => {
  const RHO_P = 3 / (4 * Math.PI); // 惑星の密度（この単位）
  /** 流体のロッシュ限界（惑星の半径を 1 とした距離）。ρp・ρs は g/cm³ */
  const rocheFluid = (rhoP, rhoS) => 2.44 * Math.cbrt(rhoP / rhoS);

  // 六方最密の格子点を球の中に取る
  function lattice(a, r) {
    const pts = [];
    const s = 2 * r, n = Math.ceil(a / s) + 2;
    for (let k = -n; k <= n; k++) for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const x = (2 * i + ((j + k) & 1)) * r;
      const y = Math.sqrt(3) * (j + ((k & 1) / 3)) * r;
      const z = (2 * Math.sqrt(6) / 3) * k * r;
      if (x * x + y * y + z * z <= (a - r) * (a - r)) pts.push([x, y, z]);
    }
    return pts;
  }

  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  /**
   * opt: a 塊の半径, r 粒子の半径, rhoRatio 塊の密度 / 惑星の密度,
   *      pos [x,y,z] 塊の中心, vel [vx,vy,vz], spin 塊の自転の角速度（z 軸）, seed
   */
  function make(opt) {
    const r = opt.r, sp = opt.loose ?? 1.12, R = rng(opt.seed || 7);
    // 格子を少し広げて揺らし、重なりのない点だけを残す。並びが崩れて流れやすい瓦礫になる
    const pts = [];
    for (const p of lattice(opt.a / sp, r)) {
      for (let tr = 0; tr < 6; tr++) {
        const q = [p[0] * sp + (R() - 0.5) * 0.5 * r, p[1] * sp + (R() - 0.5) * 0.5 * r, p[2] * sp + (R() - 0.5) * 0.5 * r];
        if (pts.every((o) => (o[0] - q[0]) ** 2 + (o[1] - q[1]) ** 2 + (o[2] - q[2]) ** 2 > 4.05 * r * r)) { pts.push(q); break; }
      }
    }
    const N = pts.length;
    const rhoS = opt.rhoRatio * RHO_P; // 崩れて詰まったあとの充填率は 0.70 ほど（計算で確かめた）
    const m = (rhoS / 0.70) * (4 / 3) * Math.PI * r * r * r;
    const s = {
      N, r, m, M: 1, t: 0,
      x: new Float64Array(N), y: new Float64Array(N), z: new Float64Array(N),
      vx: new Float64Array(N), vy: new Float64Array(N), vz: new Float64Array(N),
      ax: new Float64Array(N), ay: new Float64Array(N), az: new Float64Array(N),
      alive: new Uint8Array(N), hit: 0,
      // 接触のばね（単位質量あたり）と減衰。周期が刻みの 10 倍ほどになるように取る
      k: opt.k || 2500, cn: opt.cn || 18, ct: opt.ct ?? 0,
      eps2: (opt.eps || r) ** 2,
      tag: new Float32Array(N),
    };
    const [cx, cy, cz] = opt.pos, [ux, uy, uz] = opt.vel, w = opt.spin || 0;
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      const jx = 0, jy = 0;
      s.x[i] = cx + p[0] + jx; s.y[i] = cy + p[1] + jy; s.z[i] = cz + p[2];
      s.vx[i] = ux - w * p[1]; s.vy[i] = uy + w * p[0]; s.vz[i] = uz;
      s.alive[i] = 1;
      s.tag[i] = Math.atan2(p[1], p[0]);
    }
    return s;
  }

  function accel(s) {
    const { N, x, y, z, vx, vy, vz, ax, ay, az, alive, m, M, eps2, k, cn, ct } = s;
    const d2c = 4 * s.r * s.r, d0 = 2 * s.r;
    for (let i = 0; i < N; i++) {
      if (!alive[i]) { ax[i] = ay[i] = az[i] = 0; continue; }
      const rr = x[i] * x[i] + y[i] * y[i] + z[i] * z[i];
      const f = -M / (rr * Math.sqrt(rr));
      ax[i] = f * x[i]; ay[i] = f * y[i]; az[i] = f * z[i];
    }
    for (let i = 0; i < N; i++) {
      if (!alive[i]) continue;
      const xi = x[i], yi = y[i], zi = z[i];
      let axi = 0, ayi = 0, azi = 0;
      for (let j = i + 1; j < N; j++) {
        if (!alive[j]) continue;
        const dx = x[j] - xi, dy = y[j] - yi, dz = z[j] - zi;
        const q = dx * dx + dy * dy + dz * dz;
        const e = q + eps2;
        const g = m / (e * Math.sqrt(e));
        let fx = g * dx, fy = g * dy, fz = g * dz;
        if (q < d2c) {
          const d = Math.sqrt(q) || 1e-9, nx = dx / d, ny = dy / d, nz = dz / d;
          const rvx = vx[j] - vx[i], rvy = vy[j] - vy[i], rvz = vz[j] - vz[i];
          const vn = rvx * nx + rvy * ny + rvz * nz;
          let fn = k * (d0 - d) - cn * vn;
          if (fn < 0) fn = 0;
          // 接線の減衰（滑りにくさ）
          const tx = rvx - vn * nx, ty = rvy - vn * ny, tz = rvz - vn * nz;
          fx -= fn * nx - ct * tx; fy -= fn * ny - ct * ty; fz -= fn * nz - ct * tz;
          // 上の符号: i は −n 向きに押される。接線は j の動きに引かれる
          axi += fx; ayi += fy; azi += fz;
          ax[j] -= fx; ay[j] -= fy; az[j] -= fz;
          continue;
        }
        axi += fx; ayi += fy; azi += fz;
        ax[j] -= fx; ay[j] -= fy; az[j] -= fz;
      }
      ax[i] += axi; ay[i] += ayi; az[i] += azi;
    }
  }

  // 接触の項は質量あたりで書いたので、重力の項（m を掛けた）と合わせて加速度になる
  function step(s, dt) {
    accel(s);
    const { N, x, y, z, vx, vy, vz, ax, ay, az, alive } = s;
    for (let i = 0; i < N; i++) {
      if (!alive[i]) continue;
      vx[i] += ax[i] * dt; vy[i] += ay[i] * dt; vz[i] += az[i] * dt;
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
      if (x[i] * x[i] + y[i] * y[i] + z[i] * z[i] < 1) { alive[i] = 0; s.hit++; }
    }
    s.t += dt;
  }

  /** 塊に分ける（友だちの友だち）。戻り値は塊ごとの粒子数（多い順）と粒子ごとの塊の番号 */
  function clumps(s, link = 2.3) {
    const { N, x, y, z, alive } = s, L2 = (link * s.r) ** 2;
    const p = new Int32Array(N); for (let i = 0; i < N; i++) p[i] = i;
    const f = (i) => { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; };
    for (let i = 0; i < N; i++) {
      if (!alive[i]) continue;
      for (let j = i + 1; j < N; j++) {
        if (!alive[j]) continue;
        const dx = x[j] - x[i], dy = y[j] - y[i], dz = z[j] - z[i];
        if (dx * dx + dy * dy + dz * dz < L2) { const a = f(i), b = f(j); if (a !== b) p[a] = b; }
      }
    }
    const cnt = new Map(), id = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) if (alive[i]) { const q = f(i); cnt.set(q, (cnt.get(q) || 0) + 1); id[i] = q; }
    const sizes = [...cnt.entries()].sort((a, b) => b[1] - a[1]);
    return { sizes, id };
  }

  /** 円軌道の衛星（同期自転）を作る */
  function satellite(d, rhoRatio, a, r, seed) {
    const w = Math.sqrt(1 / (d * d * d));
    return make({ a, r, rhoRatio, pos: [d, 0, 0], vel: [0, w * d, 0], spin: w, seed });
  }

  return { RHO_P, rocheFluid, make, step, clumps, satellite };
})();
if (typeof module !== 'undefined') module.exports = RO;
