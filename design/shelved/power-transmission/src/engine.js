/* 送電のデザイン案の計算。負荷は定格の電圧で P を使う抵抗（定インピーダンス）とする */
const RHO = { al: 2.83e-8, cu: 1.72e-8 }; // 20 °C の抵抗率 Ω·m
const MU0 = 4e-7 * Math.PI;
const ETA_TR = 0.997; // 変圧器 1 台の効率
const ETA_CV = 0.993; // 変換所 1 か所の効率
/* 1 相・1 km あたりのインダクタンスと静電容量 */
const LINE = { oh: { l: 1.0e-3, c: 11e-9 }, cable: { l: 0.45e-3, c: 0.25e-6 } };

/** 電線 1 本の 1 km あたりの直流抵抗 Ω/km（A は mm²） */
const rKm = (A, mat = 'al') => (RHO[mat] / (A * 1e-6)) * 1e3;
/** 表皮効果による抵抗の増え方（丸い単線の近似） */
function skinK(A, f, mat = 'al') {
  if (!f) return 1;
  const a = Math.sqrt((A * 1e-6) / Math.PI), d = Math.sqrt(RHO[mat] / (Math.PI * f * MU0)), x = a / d;
  return x < 1.6 ? 1 + x ** 4 / 48 : x / 2 + 0.25 + 3 / (64 * x);
}
/** 表皮の深さ m */
const skinDepth = (f, mat = 'al') => Math.sqrt(RHO[mat] / (Math.PI * f * MU0));
/** 電線の許容電流の目安 A（1 本、裸のアルミより線） */
const ampacity = (A) => 9.5 * A ** 0.8;

/**
 * 電線 2 本の送電。step は電圧を変える装置（none・tr 変圧器・cv 変換所）
 * V は電線の間の電圧（交流は実効値）。L は km、P は W
 */
function twoWire({ P, L, A, V, ac, f = 50, step = 'none', mat = 'al' }) {
  /* 線のリアクタンスは案 D の三相だけで扱い、ここでは抵抗だけ */
  const k = ac ? skinK(A, f, mat) : 1, R = 2 * rKm(A, mat) * L * k, X = 0;
  const RL = (V * V) / P, I = V / Math.hypot(R + RL, X);
  const pLoad = I * I * RL, pLine = I * I * R;
  const eta = step === 'tr' ? ETA_TR : step === 'cv' ? ETA_CV : 1;
  const pIn = (pLoad + pLine) / eta, pOut = pLoad * eta;
  return { I, R, Rk: k, Vend: I * RL, pIn, pOut, pLoad, pLine, pStep: pIn - pOut - pLine, loss: pIn - pOut, lossFrac: (pIn - pOut) / pIn, bright: pOut / P, amp: ampacity(A) };
}

/**
 * 教科書の近似: 電流は 送る電力 ÷ 電圧、損失は 電流² × 抵抗（案 C）
 * 損失が送る電力に届くなら送れない
 */
function simpleLine({ P, L, A, V, ac, f = 50 }) {
  const R = 2 * rKm(A) * L * (ac ? skinK(A, f) : 1), I = P / V, pl = I * I * R, frac = pl / P;
  return { I, R, Vend: Math.max(0, V - I * R), pIn: P, pLoad: Math.max(0, P - pl), pLine: Math.min(P, pl), pOut: Math.max(0, P - pl), loss: Math.min(P, pl), lossFrac: Math.min(1, frac), bright: Math.max(0, 1 - frac), amp: ampacity(A), short: frac >= 1 };
}

/* ===== 複素数（三相の計算） ===== */
const cx = (re, im = 0) => ({ re, im });
const cadd = (a, b) => cx(a.re + b.re, a.im + b.im);
const cmul = (a, b) => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const cabs = (a) => Math.hypot(a.re, a.im);

/** 負荷の抵抗 RL を変えて、届く電力が P になる所を探す（電圧の高い側の解）。届かなければ最大の点 */
function fitLoad(run, P, RL0) {
  let a = Math.log(RL0) - 12, b = Math.log(RL0) + 4;
  /* 届く電力が最大になる RL（log RL に対して山が 1 つ） */
  for (let k = 0; k < 80; k++) { const m1 = a + (b - a) * 0.382, m2 = a + (b - a) * 0.618; if (run(Math.exp(m1)).pLoad > run(Math.exp(m2)).pLoad) b = m2; else a = m1; }
  const top = Math.exp((a + b) / 2), best = run(top);
  if (best.pLoad < P) return { ...best, short: true, pMax: best.pLoad };
  let lo = Math.log(top), hi = Math.log(RL0) + 6;
  for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (run(Math.exp(m)).pLoad > P) lo = m; else hi = m; }
  return { ...run(Math.exp(hi)), short: false, pMax: best.pLoad };
}

/**
 * 三相 3 本（1 相を nb 本の束）の送電。区間に分けた π 形の梯子で解く
 * V は線間電圧の実効値。kind は oh 架空線・cable ケーブル。届く電力が P になるよう負荷を合わせる
 */
function threePhase({ P, L, A, nb = 4, V, f = 50, kind = 'oh' }) {
  const w = 2 * Math.PI * f, ln = LINE[kind], r = (rKm(A) / nb) * skinK(A, f), x = w * ln.l * (kind === 'oh' ? 1 - 0.12 * Math.log(nb) : 1), b = w * ln.c * (kind === 'oh' ? 1 + 0.12 * Math.log(nb) : 1);
  const N = Math.max(12, Math.min(160, Math.ceil(L / 5))), dl = L / N, dz = cx(r * dl, x * dl), dy = b * dl, Vph = V / Math.sqrt(3);
  const run = (RL) => {
    let Vn = cx(1), I = cx(1 / RL), loss = 0, Imax = 0;
    for (let k = 0; k < N; k++) {
      I = cadd(I, cmul(Vn, cx(0, dy / 2)));
      loss += cabs(I) ** 2 * r * dl; Imax = Math.max(Imax, cabs(I));
      Vn = cadd(Vn, cmul(I, dz));
      I = cadd(I, cmul(Vn, cx(0, dy / 2)));
    }
    const s = Vph / cabs(Vn);
    return { pLoad: (3 * s * s) / RL, pLine: 3 * loss * s * s, Is: cabs(I) * s, Imax: Math.max(Imax, cabs(I)) * s, Vr: s * Math.sqrt(3) };
  };
  const o = fitLoad(run, P / ETA_TR, (V * V) / P);
  const pIn = (o.pLoad + o.pLine) / ETA_TR, pOut = o.pLoad * ETA_TR;
  const amp = (kind === 'cable' ? 3.4 : 9.5) * A ** 0.8 * nb;
  return { I: o.Is, Imax: o.Imax, Ic: Vph * b * L, Vr: o.Vr, pIn, pOut, pLine: o.pLine, loss: pIn - pOut, lossFrac: (pIn - pOut) / pIn, amp, short: o.short || o.Imax > amp || Math.abs(o.Vr / V - 1) > 0.1, volt: o.short || Math.abs(o.Vr / V - 1) > 0.1, hot: o.Imax > amp, pMax: o.pMax * ETA_TR };
}

/** 直流の双極（±V、電線 2 本・1 極を nb 本の束）。両端に変換所。届く電力が P になるよう負荷を合わせる */
function bipole({ P, L, A, nb = 4, V, kind = 'oh' }) {
  const Rp = (rKm(A) / nb) * L;
  const run = (RLp) => { const I = V / (Rp + RLp); return { pLoad: 2 * I * I * RLp, pLine: 2 * I * I * Rp, I, Vr: I * RLp }; };
  const o = fitLoad(run, P / ETA_CV, (2 * V * V) / P);
  const pIn = (o.pLoad + o.pLine) / ETA_CV, pOut = o.pLoad * ETA_CV, amp = (kind === 'cable' ? 3.4 : 9.5) * A ** 0.8 * nb;
  return { I: o.I, Vr: o.Vr, pIn, pOut, pLine: o.pLine, pStep: pIn - pOut - o.pLine, loss: pIn - pOut, lossFrac: (pIn - pOut) / pIn, amp, short: o.short || o.I > amp, hot: o.I > amp, pMax: o.pMax * ETA_CV };
}

/* ===== 町の配電（案 B） ===== */
/** 乱数（種つき） */
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
/**
 * 格子の道に家を並べる。道の升は 0.2 km
 * 戻り値: 交点 nodes（x, y km）・道 edges・家 houses（x, y, 近い交点）
 */
function makeTown(nx = 17, ny = 11, step = 0.2, seed = 7) {
  const R = rng(seed), nodes = [], edges = [], houses = [], id = (i, j) => j * nx + i;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) nodes.push({ i, j, x: i * step, y: j * step, adj: [] });
  const link = (a, b) => { const e = edges.length; edges.push({ a, b, len: step }); nodes[a].adj.push([b, e]); nodes[b].adj.push([a, e]); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (i < nx - 1) link(id(i, j), id(i + 1, j)); if (j < ny - 1) link(id(i, j), id(i, j + 1)); }
  /* 中心から離れるほど家がまばら */
  const cxk = ((nx - 1) * step) / 2, cyk = ((ny - 1) * step) / 2;
  for (const e of edges) {
    const A = nodes[e.a], B = nodes[e.b], mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, d = Math.hypot(mx - cxk, my - cyk);
    const n = Math.round((1.6 - d * 0.5) * (0.6 + R() * 0.8));
    for (let k = 0; k < n; k++) {
      const u = 0.15 + 0.7 * R(), side = R() < 0.5 ? -1 : 1, off = 0.035 * side;
      const x = A.x + (B.x - A.x) * u + (A.y === B.y ? 0 : off), y = A.y + (B.y - A.y) * u + (A.y === B.y ? off : 0);
      houses.push({ x, y, node: u < 0.5 ? e.a : e.b, edge: e, u });
    }
  }
  return { nx, ny, step, nodes, edges, houses, id };
}
/**
 * 発電所（交点の番号の配列）から最短の木を作り、電圧を解く
 * mode: dc 直流 110 V・ac 交流 6.6 kV と柱上変圧器・ac0 交流 110 V（変圧なし）
 * 家は定格 110 V（交流は 100 V に変圧）で Ph W の抵抗
 */
function solveTown(T, plants, { mode, A, Ph }) {
  const N = T.nodes.length, par = new Array(N).fill(-1), pe = new Array(N).fill(-1), dist = new Array(N).fill(Infinity), order = [];
  const q = [];
  for (const p of plants) { dist[p] = 0; q.push(p); }
  for (let h = 0; h < q.length; h++) { const n = q[h]; order.push(n); for (const [m, e] of T.nodes[n].adj) if (dist[m] === Infinity) { dist[m] = dist[n] + 1; par[m] = n; pe[m] = e; q.push(m); } }
  const Vs = mode === 'ac' ? 6600 : 110, Vn = Vs;
  const gN = new Array(N).fill(0);
  for (const h of T.houses) gN[h.node] += Ph / (Vn * Vn);
  const rE = 2 * rKm(A, 'cu') * T.step * (mode === 'dc' ? 1 : skinK(A, 50, 'cu'));
  /* 部分木の合成コンダクタンス */
  const G = gN.slice();
  for (let k = order.length - 1; k >= 0; k--) { const n = order[k], p = par[n]; if (p < 0) continue; if (G[n] > 0) G[p] += 1 / (rE + 1 / G[n]); }
  const V = new Array(N).fill(Vs), I = new Array(T.edges.length).fill(0);
  for (const n of order) { const p = par[n]; if (p < 0) continue; if (G[n] > 0) { const z = 1 / G[n]; V[n] = V[p] * (z / (rE + z)); I[pe[n]] = V[n] * G[n]; } else V[n] = V[p]; }
  let pLine = 0, pLoad = 0;
  for (let e = 0; e < I.length; e++) pLine += I[e] * I[e] * rE;
  for (let n = 0; n < N; n++) pLoad += V[n] * V[n] * gN[n];
  const trEta = mode === 'ac' ? ETA_TR * 0.985 : 1; // 柱上変圧器と引き込み線
  const hv = T.houses.map((h) => (V[h.node] / Vs) * (mode === 'ac' ? 100 * Math.sqrt(trEta) : 110));
  const pIn = pLoad + pLine, pOut = pLoad * trEta;
  return { V, I, rE, hv, Vs, par, pe, pIn, pOut, pLine, loss: pIn - pOut, lossFrac: (pIn - pOut) / pIn, nom: mode === 'ac' ? 100 : 110 };
}
