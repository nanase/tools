// 銀河の衝突の計算: 制限三体（Toomre & Toomre 1972 の形）
// 中心の質量 2 つ（プラマーの柔らかい重力）と、質量のない星の粒子。単位は G = 1・銀河 1 の質量 = 1
// 中心どうしには力学的摩擦の代わりの抵抗を入れ、何度かすれ違ううちに合体させる（このモックで決めた簡略）
const GX = (() => {
  const D = Math.PI / 180;
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // 円盤の回転軸。i は軌道面の法線からの傾き、w は軌道面の中での向き
  function spin(i, w) { return [Math.sin(i * D) * Math.cos(w * D), Math.sin(i * D) * Math.sin(w * D), Math.cos(i * D)]; }
  function basis(s) {
    const ref = Math.abs(s[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const u = norm(cross(ref, s));
    const v = cross(s, u);
    return [u, v];
  }

  // cfg: m2, rp, e, d1 {i,w,R,n}, d2 {i,w,R,n} | null, t0, t1, dt, snap, drag, rd, seed, rel0 {p,v}（与えると最接近から逆算しない）, extra [{g, r, ph}]（印の星）
  function create(cfg) {
    const m1 = 1, m2 = cfg.m2, M = m1 + m2;
    const E0 = cfg.eps ?? 0.13;
    const eps1 = E0, eps2 = Math.max(0.06, E0 * Math.sqrt(m2));
    const ec2 = eps1 * eps1 + eps2 * eps2;
    const dt = cfg.dt ?? 0.01;
    const drag = cfg.drag ?? 0.5, rd = cfg.rd ?? 0.9;
    // 中心どうしの相対の位置と速度
    let rp, rv, t;
    const relAcc = (p) => { const r2 = p[0] * p[0] + p[1] * p[1] + p[2] * p[2] + ec2; const f = -M / (r2 * Math.sqrt(r2)); return [p[0] * f, p[1] * f, p[2] * f]; };
    if (cfg.rel0) {
      rp = cfg.rel0.p.slice(); rv = cfg.rel0.v.slice(); t = cfg.t0;
    } else {
      rp = [cfg.rp, 0, 0]; rv = [0, Math.sqrt(M * (1 + cfg.e) / cfg.rp), 0]; t = 0;
      // 最接近から開始の時刻まで逆に解く（抵抗なし）
      const h = -0.002; let a = relAcc(rp);
      while (t > cfg.t0) {
        for (let k = 0; k < 3; k++) rv[k] += 0.5 * h * a[k];
        for (let k = 0; k < 3; k++) rp[k] += h * rv[k];
        a = relAcc(rp);
        for (let k = 0; k < 3; k++) rv[k] += 0.5 * h * a[k];
        t += h;
      }
      t = cfg.t0;
    }
    const c = new Float64Array(12); // c1 位置・c2 位置・c1 速度・c2 速度
    for (let k = 0; k < 3; k++) {
      c[k] = -m2 / M * rp[k]; c[3 + k] = m1 / M * rp[k];
      c[6 + k] = -m2 / M * rv[k]; c[9 + k] = m1 / M * rv[k];
    }
    // 星の粒子
    const rand = rng(cfg.seed ?? 7);
    const disks = [cfg.d1, cfg.d2];
    const N = (cfg.d1 ? cfg.d1.n : 0) + (cfg.d2 ? cfg.d2.n : 0) + (cfg.extra ? cfg.extra.length : 0);
    const pos = new Float64Array(3 * N), vel = new Float64Array(3 * N);
    const gal = new Uint8Array(N), r0 = new Float32Array(N), ph0 = new Float32Array(N);
    let j = 0;
    const place = (g, r, ph) => {
      const d = disks[g], m = g ? m2 : m1, eps = g ? eps2 : eps1;
      const s = spin(d.i, d.w), [u, v] = basis(s);
      const co = Math.cos(ph), si = Math.sin(ph);
      const vc = Math.sqrt(m * r * r / Math.pow(r * r + eps * eps, 1.5));
      for (let k = 0; k < 3; k++) {
        pos[3 * j + k] = c[3 * g + k] + r * (co * u[k] + si * v[k]);
        vel[3 * j + k] = c[6 + 3 * g + k] + vc * (-si * u[k] + co * v[k]);
      }
      gal[j] = g; r0[j] = r; ph0[j] = ph; j++;
    };
    for (let g = 0; g < 2; g++) {
      const d = disks[g]; if (!d) continue;
      const R = d.R, h = 0.42 * R, rin = 0.1 * R;
      for (let n = 0; n < d.n; n++) {
        let r;
        // 面密度は外側ほどゆるやかに減る（尾になる外側の星を多めに置く）
        for (;;) { r = rin + (R - rin) * rand(); if (rand() < (r / R) * (0.35 + 0.65 * Math.exp(-(r - rin) / h))) break; }
        place(g, r, rand() * 2 * Math.PI);
      }
    }
    const nExtra = cfg.extra ? cfg.extra.length : 0;
    if (cfg.extra) for (const x of cfg.extra) place(x.g, x.r, x.ph);

    const acc = new Float64Array(3 * N);
    const ca = new Float64Array(6);
    function forces() {
      const x1 = c[0], y1 = c[1], z1 = c[2], x2 = c[3], y2 = c[4], z2 = c[5];
      const e1 = eps1 * eps1, e2 = eps2 * eps2;
      for (let i = 0, o = 0; i < N; i++, o += 3) {
        let dx = x1 - pos[o], dy = y1 - pos[o + 1], dz = z1 - pos[o + 2];
        let r2 = dx * dx + dy * dy + dz * dz + e1;
        let f = m1 / (r2 * Math.sqrt(r2));
        let ax = dx * f, ay = dy * f, az = dz * f;
        dx = x2 - pos[o]; dy = y2 - pos[o + 1]; dz = z2 - pos[o + 2];
        r2 = dx * dx + dy * dy + dz * dz + e2;
        f = m2 / (r2 * Math.sqrt(r2));
        acc[o] = ax + dx * f; acc[o + 1] = ay + dy * f; acc[o + 2] = az + dz * f;
      }
      const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
      const r2 = dx * dx + dy * dy + dz * dz + ec2;
      const f = 1 / (r2 * Math.sqrt(r2));
      // 抵抗: 近いほど強く、相対の速さに比例
      const k = drag / Math.pow(1 + (dx * dx + dy * dy + dz * dz) / (rd * rd), 1.5);
      const dvx = c[9] - c[6], dvy = c[10] - c[7], dvz = c[11] - c[8];
      ca[0] = m2 * dx * f + (m2 / M) * k * dvx; ca[1] = m2 * dy * f + (m2 / M) * k * dvy; ca[2] = m2 * dz * f + (m2 / M) * k * dvz;
      ca[3] = -m1 * dx * f - (m1 / M) * k * dvx; ca[4] = -m1 * dy * f - (m1 / M) * k * dvy; ca[5] = -m1 * dz * f - (m1 / M) * k * dvz;
    }
    forces();
    const snaps = [];
    const dims = cfg.dims ?? 3;
    // コマの間隔。中心どうしが遠い間は粗くしてよい（snapFar）
    const snapNear = cfg.snap ?? 0.05, snapFar = cfg.snapFar ?? snapNear;
    let next = t;
    function save() {
      const p = new Float32Array(dims * N);
      if (dims === 3) for (let i = 0; i < 3 * N; i++) p[i] = pos[i];
      else for (let i = 0; i < N; i++) { p[2 * i] = pos[3 * i]; p[2 * i + 1] = pos[3 * i + 1]; }
      snaps.push({ t, p, c: [c[0], c[1], c[2], c[3], c[4], c[5]] });
      const sep = Math.hypot(c[3] - c[0], c[4] - c[1], c[5] - c[2]);
      next = t + (sep > 8 ? snapFar : snapNear) - 1e-9;
    }
    save();
    const run = {
      cfg, N, nExtra, gal, r0, ph0, m1, m2, snaps, dims, done: false, t0: cfg.t0, t1: cfg.t1,
      vel, pos,
      // 時間の予算（ms）の分だけ進める
      step(ms) {
        if (run.done) return;
        const end = performance.now() + ms;
        while (performance.now() < end) {
          for (let s = 0; s < 20; s++) {
            const h2 = 0.5 * dt;
            for (let i = 0; i < 3 * N; i++) vel[i] += h2 * acc[i];
            for (let k = 0; k < 6; k++) c[6 + k] += h2 * ca[k];
            for (let i = 0; i < 3 * N; i++) pos[i] += dt * vel[i];
            for (let k = 0; k < 6; k++) c[k] += dt * c[6 + k];
            forces();
            for (let i = 0; i < 3 * N; i++) vel[i] += h2 * acc[i];
            for (let k = 0; k < 6; k++) c[6 + k] += h2 * ca[k];
            t += dt;
            if (t >= next) save();
            if (t >= cfg.t1 - 1e-9) { run.done = true; run.finish(); return; }
          }
        }
      },
      finish() {
        // 中心どうしの距離の極小（最接近）と、合体した時刻
        const ev = []; let merged = null;
        const sep = snaps.map((s) => Math.hypot(s.c[3] - s.c[0], s.c[4] - s.c[1], s.c[5] - s.c[2]));
        for (let i = 1; i < sep.length - 1; i++) if (sep[i] < sep[i - 1] && sep[i] <= sep[i + 1] && (sep[i] > 0.12 || !ev.length)) ev.push({ t: snaps[i].t, d: sep[i] });
        for (let i = sep.length - 1; i >= 0; i--) { if (sep[i] > 0.12) { if (i < sep.length - 1) merged = snaps[i + 1].t; break; } }
        if (sep.every((d) => d <= 0.12)) merged = snaps[0].t;
        run.peri = ev; run.merged = merged; run.sep = sep;
      },
      at(tq) { // 時刻 tq の直前のコマの番号
        let lo = 0, hi = snaps.length - 1;
        if (tq <= snaps[0].t) return 0;
        if (tq >= snaps[hi].t) return hi;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (snaps[m].t <= tq) lo = m; else hi = m; }
        return lo;
      },
      last() { return snaps[snaps.length - 1].t; },
      vrel() { return Math.hypot(c[9] - c[6], c[10] - c[7], c[11] - c[8]); },
    };
    return run;
  }

  // 星がどこにいるか: 0 自分の円盤・1 相手の円盤・2 外（尾と橋）
  function where(run, snap, i) {
    const p = snap.p, c = snap.c, g = run.gal[i];
    let x, y, z;
    if (run.dims === 3) { x = p[3 * i]; y = p[3 * i + 1]; z = p[3 * i + 2]; } else { x = p[2 * i]; y = p[2 * i + 1]; z = 0; }
    const R1 = run.cfg.d1.R, R2 = run.cfg.d2 ? run.cfg.d2.R : 0.75 * Math.sqrt(run.m2);
    const zc1 = run.dims === 3 ? c[2] : 0, zc2 = run.dims === 3 ? c[5] : 0;
    const d1 = Math.hypot(x - c[0], y - c[1], z - zc1);
    const d2 = Math.hypot(x - c[3], y - c[4], z - zc2);
    const in1 = d1 < 1.35 * R1, in2 = d2 < 1.35 * R2;
    if (g === 0) return in1 ? 0 : in2 ? 1 : 2;
    return in2 ? 0 : in1 ? 1 : 2;
  }
  function outFrac(run, snap) {
    let n = 0, m = 0;
    const N = run.N - run.nExtra;
    for (let i = 0; i < N; i++) { const w = where(run, snap, i); if (w === 2) n++; else if (w === 1) m++; }
    return { out: n / N, moved: m / N };
  }
  return { create, where, outFrac, spin, D };
})();
if (typeof module !== 'undefined') module.exports = GX;
