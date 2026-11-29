// 加熱型の間欠泉の 1 次元模型（試作 4）。導管の水を下から積んだ塊で表す。
// 塊ごとに液体の水 m [kg]・水温 T [°C]・蒸気 s [kg]。塊の位置は下から体積を積んで決め、高さ hmin〜hmax に分け直す。
// 圧力は上の塊の重さ（密度 × g × 高さ）。沸点を超えた水は沸騰し、蒸気は上の塊へ移り、冷たい水に触れると凝縮する。
// 積んだ体積が導管に入りきらない分は、時定数 tauOut で上から噴き出す（質量は閉塞の上限まで）。

const G = 9.81, CP = 4200, RHO = 950, MW = 0.018, RGAS = 8.314;
export const latent = (T) => (2501 - 2.36 * T) * 1000;
// Antoine（水、99〜374 °C）。P [Pa]。本実装では IF97 に替える
export const psat = (T) => 133.322 * 10 ** (8.14019 - 1810.94 / (244.485 + T));
export const tsat = (P) => 1810.94 / (8.14019 - Math.log10(P / 133.322)) - 244.485;
const rhoV = (P, T) => (P * MW) / (RGAS * (T + 273.15));
/** オールド・フェイスフルに寄せた導管の形 [深さ m, 断面積 m²]。口 0.6×1 m、深さ約 7 m で径約 10 cm、7〜11 m に空洞 */
export const OF_SHAPE = [[0, 0.6], [1, 0.5], [3, 0.32], [5.5, 0.14], [6.4, 0.04], [6.7, 0.012], [7.1, 0.012], [7.4, 1.1], [8, 2.0], [10.4, 2.0], [11, 0.9], [22, 0.7]];
export const shapeArea = (tab, neck = 0.012) => (d) => {
  let i = 0;
  while (i < tab.length - 2 && d > tab[i + 1][0]) i++;
  const [d0, a0] = tab[i], [d1, a1] = tab[i + 1], u = Math.max(0, Math.min(1, (d - d0) / (d1 - d0)));
  return Math.max(neck, a0 + (a1 - a0) * u);
};

export function makeGeyser(o = {}) {
  const c = {
    depth: 22, patm: 77000, // 標高 2240 m
    neck: 0.012,
    tin: 85, // 流れ込む水の温度
    pres: 1.5, // 帯水層の水位（地表から下へ m）
    kin: 4, // 流れ込みやすさ [kg/s/m]
    heat: 0.3e6, heatDepth: 4, // 底の加熱 [W] と入る範囲 [m]
    ub: 0.4, uv: 20, // 泡の上がる速さ [m/s]、蒸気が多いときの上乗せ
    mix: 0.02, mixU: 0.05, // 熱の混ざりやすさ [m²/s]（安定・不安定）
    tauC: 2, tauF: 0.5, // 凝縮・沸騰の時定数 [s]
    tauOut: 1, // 入りきらない分が噴き出す時定数 [s]
    cool: 25, // 水面の冷え [W/m²/K]
    Gc: 12000, // 閉塞の質量流束 [kg/m²/s]
    hmin: 0.06, hmax: 0.25, // 塊の高さ [m]
    nz: 440, // 導管の体積表の分割
    ...o,
  };
  if (!c.area) c.area = shapeArea(OF_SHAPE, c.neck);
  const nz = c.nz, hz = c.depth / nz;
  const Az = Array.from({ length: nz }, (_, k) => c.area(c.depth - (k + 0.5) * hz));
  const Vc = [0];
  for (let k = 0; k < nz; k++) Vc.push(Vc[k] + Az[k] * hz);
  const Vtot = Vc[nz], Amin = Math.min(...Az);
  const zOf = (v) => {
    if (v >= Vtot) return c.depth + (v - Vtot) / Az[nz - 1];
    let lo = 0, hi = nz;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (Vc[mid] <= v) lo = mid; else hi = mid; }
    return (lo + (v - Vc[lo]) / Az[lo]) * hz;
  };
  const vOf = (z) => { if (z >= c.depth) return Vtot + (z - c.depth) * Az[nz - 1]; const k = Math.max(0, Math.min(nz - 1, Math.floor(z / hz))); return Vc[k] + (z - k * hz) * Az[k]; };
  let m = [], T = [], s = [], P = [], z0 = [], z1 = [];
  // 初め: 満水、高さ 0.15 m ごとの塊
  for (let z = 0; z < c.depth - 1e-9; z += 0.15) { const v = vOf(Math.min(c.depth, z + 0.15)) - vOf(z); m.push(v * RHO); T.push(0); s.push(0); }
  const st = { t: 0, out: 0, outRate: 0, steamOut: 0, steamRate: 0, inRate: 0, top: 0, vol: 0, phase: 'heat' };
  const volOf = (j, p) => m[j] / RHO + (s[j] > 0 ? s[j] / rhoV(p, T[j]) : 0);
  function layout() {
    const n = m.length;
    P.length = z0.length = z1.length = n;
    for (let it = 0; it < 2; it++) {
      let v = 0;
      for (let j = 0; j < n; j++) { z0[j] = zOf(v); v += volOf(j, P[j] || c.patm + RHO * G * Math.max(0, c.depth - z0[j])); z1[j] = zOf(v); }
      st.vol = v;
      let p = c.patm;
      for (let j = n - 1; j >= 0; j--) {
        const h = z1[j] - z0[j], rho = (m[j] + s[j]) / Math.max(volOf(j, P[j] || p), 1e-9), half = (G * rho * h) / 2;
        P[j] = p + half; p = P[j] + half;
      }
    }
  }
  /** 高すぎる塊を分け、低すぎる塊を上とまとめる */
  function regrid() {
    for (let j = 0; j < m.length; j++) {
      const h = z1[j] - z0[j];
      if (h > c.hmax && m[j] > 0.02) {
        const k = Math.min(8, Math.ceil(h / c.hmax));
        const mm = m[j] / k, ss = s[j] / k;
        m.splice(j, 1, ...Array(k).fill(mm)); s.splice(j, 1, ...Array(k).fill(ss)); T.splice(j, 1, ...Array(k).fill(T[j]));
        P.splice(j, 1, ...Array(k).fill(P[j])); z0.splice(j, 1, ...Array(k).fill(z0[j])); z1.splice(j, 1, ...Array(k).fill(z1[j]));
        j += k - 1;
      } else if (h < c.hmin && j + 1 < m.length && z1[j + 1] - z0[j] < c.hmax) {
        const mm = m[j] + m[j + 1];
        T[j] = mm > 0 ? (T[j] * m[j] + T[j + 1] * m[j + 1]) / mm : T[j]; m[j] = mm; s[j] += s[j + 1]; z1[j] = z1[j + 1];
        m.splice(j + 1, 1); T.splice(j + 1, 1); s.splice(j + 1, 1); P.splice(j + 1, 1); z0.splice(j + 1, 1); z1.splice(j + 1, 1);
      }
    }
  }
  layout();
  for (let j = 0; j < m.length; j++) T[j] = Math.min(c.tin, tsat(P[j]) - 8);

  let step = function (dt) {
    layout();
    let n = m.length;
    // 流れ込み: 帯水層の水位と底の圧力の差
    const drive = c.depth - c.pres - (n ? (P[0] - c.patm) / (RHO * G) : 0);
    const qin = drive > 0 ? c.kin * drive : 0;
    st.inRate = qin;
    if (qin > 0) {
      const dm = qin * dt;
      if (!n) { m.push(0); T.push(c.tin); s.push(0); P.push(c.patm); z0.push(0); z1.push(0); n = 1; }
      T[0] = (T[0] * m[0] + c.tin * dm) / (m[0] + dm); m[0] += dm;
    }
    // 加熱（底から heatDepth の範囲。濡れている割合を掛ける）
    if (c.heat && n) {
      let mt = 0; for (let j = 0; j < n && z0[j] < c.heatDepth; j++) mt += m[j];
      const q = c.heat * Math.min(1, mt / (vOf(c.heatDepth) * RHO));
      if (mt > 1) for (let j = 0; j < n && z0[j] < c.heatDepth; j++) T[j] += (q * dt) / (mt * CP);
    }
    // 沸騰と凝縮
    for (let j = 0; j < n; j++) {
      if (m[j] < 1e-6) continue;
      const ts = tsat(P[j]), L = latent(ts);
      if (T[j] > ts) {
        const dm = Math.min(m[j], (m[j] * CP * (T[j] - ts)) / L) * (1 - Math.exp(-dt / c.tauF));
        T[j] -= (dm * L) / (m[j] * CP); m[j] -= dm; s[j] += dm;
      } else if (s[j] > 0) {
        const cap = (m[j] * CP * (ts - T[j])) / L, dm = Math.min(s[j], cap * (1 - Math.exp(-dt / c.tauC)));
        s[j] -= dm; T[j] = (T[j] * m[j] + ts * dm) / (m[j] + dm) + (dm * L) / ((m[j] + dm) * CP); m[j] += dm;
      }
    }
    // 泡が上がる
    for (let j = n - 1; j >= 0; j--) {
      if (s[j] <= 0) continue;
      const h = Math.max(z1[j] - z0[j], 1e-3), vs = s[j] / rhoV(P[j], T[j]), al = vs / (vs + m[j] / RHO);
      const ds = s[j] * Math.min(1, ((c.ub + c.uv * al * al) * dt) / h);
      s[j] -= ds;
      if (j === n - 1) st.steamOut += ds; else s[j + 1] += ds;
    }
    // 熱の混ざり
    for (let j = 0; j < n - 1; j++) {
      if (m[j] < 1e-3 || m[j + 1] < 1e-3) continue;
      const D = T[j] > T[j + 1] ? c.mixU : c.mix, h = Math.max(0.05, (z1[j + 1] - z0[j]) / 2);
      const k = Math.min(0.25, (D * dt) / (h * h)), q = k * Math.min(m[j], m[j + 1]) * (T[j] - T[j + 1]);
      T[j] -= q / m[j]; T[j + 1] += q / m[j + 1];
    }
    // 水面の冷え
    if (n) { const j = n - 1, a = Az[Math.max(0, Math.min(nz - 1, Math.floor(Math.min(z1[j], c.depth - 1e-3) / hz)))]; if (m[j] > 0.5) T[j] -= (c.cool * a * (T[j] - 15) * dt) / (m[j] * CP); }
    // 噴き出し: 入りきらない体積を時定数 tauOut で上から出す
    layout();
    n = m.length;
    let over = (st.vol - Vtot) * Math.min(1, dt / c.tauOut), lim = c.Gc * Amin * dt, outW = 0, outS = 0;
    while (over > 1e-9 && n && lim > 1e-9) {
      const j = n - 1, vj = volOf(j, P[j]);
      let f = Math.min(1, over / Math.max(vj, 1e-12));
      if ((m[j] + s[j]) * f > lim) f = lim / (m[j] + s[j]);
      const dw = m[j] * f, ds = s[j] * f;
      m[j] -= dw; s[j] -= ds; outW += dw; outS += ds; lim -= dw + ds; over -= vj * f;
      if (m[j] + s[j] < 1e-6) { m.pop(); T.pop(); s.pop(); P.pop(); z0.pop(); z1.pop(); n--; }
      if (f < 1) break;
    }
    regrid();
    st.outRate = outW / dt; st.out += outW; st.steamOut += outS;
    st.top = m.length ? z1[m.length - 1] : 0;
    st.t += dt;
  };
  // 段階: fill 溜まる・heat 温まる・over 溢れる・erupt 噴出・steam 蒸気
  let lastErupt = -1e9, steamPrev = 0, lastOver = -1e9, lastSteam = -1e9, acc = 0, lastHigh = -1e9, since = 0, srS = 0;
  const phaseOf = (dt) => {
    const sr = (st.steamOut - steamPrev) / dt; steamPrev = st.steamOut;
    srS += (sr - srS) * Math.min(1, dt / 3); st.steamRate = srS;
    if (st.outRate > 30) { acc += st.outRate * dt; lastHigh = st.t; } else if (st.t - lastHigh > 20) acc = 0;
    if ((st.outRate > 30 && acc > 1500) || (st.phase === 'erupt' && st.t - lastHigh < 8)) { lastErupt = st.t; return 'erupt'; }
    if (st.t - lastErupt < 900 && srS > 0.3) lastSteam = st.t;
    if (st.t - lastErupt < 900 && st.t - lastSteam < 20) return 'steam';
    if (st.outRate > 0.2) { lastOver = st.t; return 'over'; }
    if (st.t - lastOver < 30) return 'over';
    const full = c.depth - c.pres;
    const want = st.top < full - 1.5 ? 'fill' : st.top > full - 1 ? 'heat' : st.phase === 'fill' ? 'fill' : 'heat';
    if (st.phase !== 'fill' && st.phase !== 'heat') return want;
    if (want === st.phase) { since = st.t; return want; }
    return st.t - since > 30 ? want : st.phase;
  };
  const step0 = step;
  step = (dt) => { step0(dt); st.phase = phaseOf(dt); };
  const r4 = (a) => a.map((v) => Math.round(v * 1e4) / 1e4);
  const getState = () => JSON.stringify({ m: r4(m), T: r4(T), s: r4(s), st, lastErupt, steamPrev, lastOver, lastSteam, acc, lastHigh, since, srS });
  const setState = (j) => { const q = JSON.parse(j); m = q.m; T = q.T; s = q.s; Object.assign(st, q.st); ({ lastErupt, steamPrev, lastOver, lastSteam, acc, lastHigh } = q); since = q.since ?? 0; srS = q.srS ?? 0; P = []; z0 = []; z1 = []; layout(); };
  /** 深さの格子（dz ごと）へ均した値: 水の割合・水温・沸点・泡の割合 */
  function profile(dz = 0.25) {
    const nd = Math.round(c.depth / dz), fw = new Float64Array(nd), tw = new Float64Array(nd), ts = new Float64Array(nd), al = new Float64Array(nd);
    for (let j = 0; j < m.length; j++) {
      const da = c.depth - Math.min(z1[j], c.depth), db = c.depth - z0[j];
      if (db <= da) continue;
      const vs = s[j] > 0 ? s[j] / rhoV(P[j], T[j]) : 0, a = vs / (vs + m[j] / RHO + 1e-12), t1 = tsat(P[j]);
      for (let k = Math.max(0, Math.floor(da / dz)); k < Math.min(nd, Math.ceil(db / dz)); k++) {
        const w = Math.min(db, (k + 1) * dz) - Math.max(da, k * dz);
        if (w <= 0) continue;
        fw[k] += w; tw[k] += w * T[j]; ts[k] += w * t1; al[k] += w * a;
      }
    }
    for (let k = 0; k < nd; k++) if (fw[k] > 0) { tw[k] /= fw[k]; ts[k] /= fw[k]; al[k] /= fw[k]; fw[k] /= dz; }
    return { dz, nd, fw, tw, ts, al };
  }
  return { c, st, step: (dt) => step(dt), getState, setState, profile, tsat, Vtot, Amin, get m() { return m; }, get T() { return T; }, get s() { return s; }, get P() { return P; }, get z0() { return z0; }, get z1() { return z1; } };
}
