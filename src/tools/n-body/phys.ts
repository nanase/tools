/**
 * N 体問題の計算の本体（DOM に触れない。メインスレッドと Worker の両方で使う）。
 * - 少数の天体: 時間変換したリープフロッグ（LogH）を Bulirsch–Stoer で外挿する。質量のある天体が 1 つ以下なら 4 次 Hermite
 * - 多数の天体: Barnes–Hut の八分木で力を数える。質量 0 の星（試験粒子）は質量のある天体の動きに従わせる
 * - 合体: 質量の 1/3 乗に比例する半径の中に入った 2 体を、運動量を保って 1 つにする
 *
 * 軟化: 場面の軟化の長さ（eps2、星団と銀河の衝突だけ）はすべての組に適用する。
 * 星の雲・円盤の粒子は個別の軟化の長さ sf を持ち、粒子が入る組にだけ大きいほうを適用する（名前のある天体どうしには適用しない）
 */

/** 八分木（配列で持つ。箱の番号で引く） */
export interface Tree {
  n: number;
  cap: number;
  /** 木の並びの天体の番号 */
  idx: Int32Array;
  tmp: Int32Array;
  /** 箱の中の天体の範囲（idx の lo〜hi） */
  lo: Int32Array;
  hi: Int32Array;
  /** 箱の中心と半辺 */
  cx: Float64Array;
  cy: Float64Array;
  cz: Float64Array;
  h: Float64Array;
  /** 箱の質量と重心 */
  M: Float64Array;
  px: Float64Array;
  py: Float64Array;
  pz: Float64Array;
  /** 重心から箱のいちばん遠い角までの距離の 2 乗 */
  b2: Float64Array;
  /** 最初の子の番号と子の数 */
  c0: Int32Array;
  nc: Uint8Array;
  /** 32 体以下のまとまり（相互作用の表を使い回す単位）の箱の番号 */
  grp: Int32Array;
  dep: Uint8Array;
  /** 辿るときの積み上げ・近似した箱・直接数える天体の作業域 */
  st: Int32Array;
  cl: Float64Array;
  pl: Int32Array;
  nn: number;
  ng: number;
}

/** 計算の状態。天体ごとの値は番号 i の配列で持つ（位置と速度は 3 i〜3 i + 2） */
export interface Sys {
  n: number;
  x: Float64Array;
  v: Float64Array;
  m: Float64Array;
  /** 固定（動かさない） */
  fx: Uint8Array;
  /** 星の雲・円盤の粒子の軟化の長さ（0 は名前のある天体） */
  sf: Float64Array;
  /** 色の番号・星の面に描く星か・手で変えた星か・番号・名前（計算には使わない。並べ替えで一緒に動かす） */
  col: Uint8Array;
  ps: Uint8Array;
  ed: Uint8Array;
  id: Int32Array;
  name: string[];
  G: number;
  eps2: number;
  /** 合体の半径の係数（半径 = rcol × m^(1/3)） */
  rcol: number;
  /** Barnes–Hut の開き角 */
  theta: number;
  /** Hermite の刻みの係数 */
  eta: number;
  /** 試験粒子の刻みの係数 */
  etaT: number;
  dtMax: number;
  /** 多数の計算の刻みの基準 */
  dtBase: number;
  /** 質量のある雲・円盤の粒子があり、刻みを加速度で縮める */
  adapt: boolean;
  t: number;
  steps: number;
  dt: number;
  merges: number;
  /* 質量のある天体（mi）と質量 0 の天体（ti）の番号 */
  mi: Int32Array;
  nm: number;
  ti: Int32Array;
  nt: number;
  hasSf: boolean;
  alg: '' | 'bs' | 'h' | 'free';
  /* Bulirsch–Stoer の作業域 */
  rc: Float64Array;
  ba: Float64Array;
  y0: Float64Array;
  R0: Float64Array[];
  R1: Float64Array[];
  /** 時間変換の保存量（−E）と、前の段の位置のエネルギー */
  B: number;
  lastU: number;
  /** 変換した時間での刻み */
  H: number;
  hit: boolean;
  /* Hermite と多数の計算の作業域 */
  a: Float64Array;
  j: Float64Array;
  xp: Float64Array;
  vp: Float64Array;
  a1: Float64Array;
  j1: Float64Array;
  tree: Tree | null;
  oi: Int32Array;
  ab: Float64Array;
  /** 合体で消えた天体の番号（id）を書く先。null なら書かない */
  rm: number[] | null;
}

const F0 = new Float64Array(0);
const I0 = new Int32Array(0);

/** n 体の空の状態 */
export function mkSys(n: number, G: number, rcol = 0, dtMax = 0.02): Sys {
  return {
    n,
    x: new Float64Array(3 * n),
    v: new Float64Array(3 * n),
    m: new Float64Array(n),
    fx: new Uint8Array(n),
    sf: new Float64Array(n),
    col: new Uint8Array(n),
    ps: new Uint8Array(n),
    ed: new Uint8Array(n),
    id: new Int32Array(n),
    name: new Array<string>(n).fill(''),
    G,
    eps2: 0,
    rcol,
    theta: 0.7,
    eta: 0.02,
    etaT: 0.0125,
    dtMax,
    dtBase: 0.01,
    adapt: false,
    t: 0,
    steps: 0,
    dt: 0,
    merges: 0,
    mi: I0,
    nm: 0,
    ti: I0,
    nt: 0,
    hasSf: false,
    alg: '',
    rc: F0,
    ba: F0,
    y0: F0,
    R0: [],
    R1: [],
    B: 0,
    lastU: 0,
    H: 0,
    hit: false,
    a: F0,
    j: F0,
    xp: F0,
    vp: F0,
    a1: F0,
    j1: F0,
    tree: null,
    oi: I0,
    ab: F0,
    rm: null,
  };
}

/** 質量のある天体と質量 0 の天体の番号を作り直す */
export function massIdx(S: Sys): void {
  const n = S.n,
    mi = new Int32Array(n),
    ti = new Int32Array(n);
  let nm = 0,
    nt = 0,
    hs = false;
  if (S.sf.length !== n) S.sf = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (S.m[i] > 0) mi[nm++] = i;
    else ti[nt++] = i;
    if (S.sf[i] > 0) hs = true;
  }
  S.mi = mi;
  S.nm = nm;
  S.ti = ti;
  S.nt = nt;
  S.hasSf = hs;
}

/** 長さ len の配列にする（長さが違えば作り直す） */
const need = (a: Float64Array, len: number): Float64Array => (a.length === len ? a : new Float64Array(len));

/** 組の軟化の 2 乗 */
export const pe2 = (E2: number, a: number, b: number): number => (a > 0 || b > 0 ? Math.max(E2, a * a, b * b) : E2);

/** 合体の半径を作り直す */
function collRadii(S: Sys): void {
  S.rc = need(S.rc, S.n);
  for (let i = 0; i < S.n; i++) S.rc[i] = collR(S, i);
}

/* ===== 少数の天体: 時間変換した Leapfrog（LogH）を Bulirsch–Stoer で外挿する =====
   dt = ds / U と時間を変えると、近づくほど刻みが自動で細かくなる（2 体なら軌道がずれない）。
   Leapfrog は時間に対称なので h² の多項式で外挿でき、許容誤差に届くまで分割数を増やす */

/** 位置 q での加速度を a に書き、位置のエネルギーの大きさ U（正）を返す。合体の半径に入った組があれば S.hit */
function bsAcc(S: Sys, q: Float64Array, a: Float64Array): number {
  const { m, G, eps2: E2, mi, nm, ti, nt, fx, rc, sf, hasSf: hs } = S;
  let U = 0,
    hit = false;
  a.fill(0);
  for (let p = 0; p < nm; p++) {
    const i = mi[p],
      b = 3 * i,
      xi = q[b],
      yi = q[b + 1],
      zi = q[b + 2],
      si = hs ? sf[i] : 0;
    for (let r = p + 1; r < nm; r++) {
      const k = mi[r],
        c = 3 * k,
        dx = q[c] - xi,
        dy = q[c + 1] - yi,
        dz = q[c + 2] - zi,
        r2 = dx * dx + dy * dy + dz * dz,
        rr = rc[i] + rc[k];
      if (r2 < rr * rr) hit = true;
      const s2 = r2 + (hs ? pe2(E2, si, sf[k]) : E2);
      if (s2 === 0) continue;
      const ri = 1 / Math.sqrt(s2),
        f = G * ri * ri * ri;
      U += G * m[i] * m[k] * ri;
      if (!fx[i]) {
        a[b] += f * m[k] * dx;
        a[b + 1] += f * m[k] * dy;
        a[b + 2] += f * m[k] * dz;
      }
      if (!fx[k]) {
        a[c] -= f * m[i] * dx;
        a[c + 1] -= f * m[i] * dy;
        a[c + 2] -= f * m[i] * dz;
      }
    }
  }
  for (let p = 0; p < nt; p++) {
    const i = ti[p];
    if (fx[i]) continue;
    const b = 3 * i,
      xi = q[b],
      yi = q[b + 1],
      zi = q[b + 2],
      si = hs ? sf[i] : 0;
    let ax = 0,
      ay = 0,
      az = 0;
    for (let r = 0; r < nm; r++) {
      const k = mi[r],
        c = 3 * k,
        dx = q[c] - xi,
        dy = q[c + 1] - yi,
        dz = q[c + 2] - zi,
        r2 = dx * dx + dy * dy + dz * dz;
      const s2 = r2 + (hs ? pe2(E2, si, sf[k]) : E2);
      if (s2 === 0) continue;
      const ri = 1 / Math.sqrt(s2),
        f = G * m[k] * ri * ri * ri;
      ax += f * dx;
      ay += f * dy;
      az += f * dz;
    }
    a[b] = ax;
    a[b + 1] = ay;
    a[b + 2] = az;
  }
  if (hit) S.hit = true;
  return U;
}

/** 運動のエネルギー（固定した天体と質量 0 の天体は数えない） */
function kin(S: Sys, v: Float64Array): number {
  let T = 0;
  for (let p = 0; p < S.nm; p++) {
    const i = S.mi[p];
    if (S.fx[i]) continue;
    const b = 3 * i;
    T += 0.5 * S.m[i] * (v[b] * v[b] + v[b + 1] * v[b + 1] + v[b + 2] * v[b + 2]);
  }
  return T;
}

/** 変換した時間で H を N 等分した LogH の Leapfrog。y は [位置, 速度, 時刻] */
function bsLeap(S: Sys, y0: Float64Array, H: number, N: number, y: Float64Array): void {
  y.set(y0);
  const n = S.n,
    n3 = 3 * n,
    q = y.subarray(0, n3),
    v = y.subarray(n3, 2 * n3),
    a = S.ba,
    fx = S.fx,
    B = S.B,
    h = H / N;
  for (let s = 0; s <= N; s++) {
    const hh = s === 0 || s === N ? h / 2 : h;
    let w = kin(S, v) + B;
    if (!(w > 0)) w = S.lastU || 1;
    const dt = hh / w;
    y[2 * n3] += dt;
    for (let i = 0; i < n; i++) {
      if (fx[i]) continue;
      const b = 3 * i;
      q[b] += dt * v[b];
      q[b + 1] += dt * v[b + 1];
      q[b + 2] += dt * v[b + 2];
    }
    if (s === N) break;
    let U = bsAcc(S, q, a);
    if (!(U > 0)) U = S.lastU || 1;
    S.lastU = U;
    const dk = h / U;
    for (let k = 0; k < n3; k++) v[k] += dk * a[k];
  }
}

/** 外挿に使う分割数の並び */
const NS = [2, 4, 6, 8, 10, 12, 14, 16];

/** Bulirsch–Stoer の準備（天体の並びや値を変えたら呼び直す） */
export function bsInit(S: Sys): void {
  massIdx(S);
  const n = S.n,
    L = 6 * n + 1;
  S.ba = need(S.ba, 3 * n);
  collRadii(S);
  S.y0 = need(S.y0, L);
  if (S.R0.length !== NS.length || S.R0[0].length !== L) {
    S.R0 = NS.map(() => new Float64Array(L));
    S.R1 = NS.map(() => new Float64Array(L));
  }
  S.hit = false;
  let U = bsAcc(S, S.x, S.ba);
  if (!(U > 0)) U = 1;
  S.lastU = U;
  S.B = U - kin(S, S.v);
  /* 初めの刻み: いちばん速く回る組の力学的な時間の 1/50 */
  const td = dynTime(S, S.x);
  S.H = ((Number.isFinite(td) ? td : 1) / 50) * U;
  S.dt = S.H / U;
}

/** いちばん短い組の力学的な時間 √(r³/(G(m+m'))) （軟化を含む） */
export function dynTime(S: Sys, X: Float64Array): number {
  let td = Infinity;
  const { mi, nm, sf, hasSf: hs } = S;
  for (let p = 0; p < nm; p++) {
    const i = mi[p];
    for (let r = p + 1; r < nm; r++) {
      const k = mi[r],
        dx = X[3 * k] - X[3 * i],
        dy = X[3 * k + 1] - X[3 * i + 1],
        dz = X[3 * k + 2] - X[3 * i + 2],
        s2 = dx * dx + dy * dy + dz * dz + (hs ? pe2(S.eps2, sf[i], sf[k]) : S.eps2);
      if (s2 > 0) td = Math.min(td, Math.sqrt((s2 * Math.sqrt(s2)) / (S.G * (S.m[i] + S.m[k]))));
    }
  }
  return td;
}

/**
 * 1 段進める。Hmax は変換した時間での刻みの上限、tol は相対の許容誤差。合体の半径に入った組があれば true。
 * 許容誤差に届くまで刻みを縮めて試し直す。収まらないときも止めない（まれ）。値が壊れたときは進めない
 */
export function bsStep(S: Sys, Hmax: number, tol: number): boolean {
  const n = S.n,
    n3 = 3 * n,
    L = 6 * n + 1,
    y0 = S.y0;
  y0.set(S.x, 0);
  y0.set(S.v, n3);
  y0[2 * n3] = S.t;
  S.hit = false;
  let best: Float64Array | null = null;
  for (let tries = 0; tries < 40; tries++) {
    const H = Math.min(S.H, Hmax);
    let prev = S.R0,
      cur = S.R1;
    for (let k = 0; k < NS.length; k++) {
      bsLeap(S, y0, H, NS[k], cur[0]);
      for (let j = 1; j <= k; j++) {
        const r = (NS[k] / NS[k - j]) ** 2 - 1,
          A = cur[j - 1],
          Bp = prev[j - 1],
          C = cur[j];
        for (let i = 0; i < L; i++) C[i] = A[i] + (A[i] - Bp[i]) / r;
      }
      if (k >= 2) {
        const X = cur[k],
          Y = cur[k - 1];
        let eq = 0,
          sq = 0,
          ev = 0,
          sv = 0;
        for (let i = 0; i < n3; i++) {
          const d = Math.abs(X[i] - Y[i]);
          if (d > eq) eq = d;
          const s = Math.abs(X[i]);
          if (s > sq) sq = s;
        }
        for (let i = n3; i < 2 * n3; i++) {
          const d = Math.abs(X[i] - Y[i]);
          if (d > ev) ev = d;
          const s = Math.abs(X[i]);
          if (s > sv) sv = s;
        }
        const et = Math.abs(X[2 * n3] - Y[2 * n3]) / Math.max(1e-300, Math.abs(X[2 * n3] - y0[2 * n3]));
        const err = Math.max(eq / (sq || 1), ev / (sv || 1), et) / tol;
        if (!Number.isNaN(err)) best = X;
        if (err <= 1) {
          S.x.set(X.subarray(0, n3));
          S.v.set(X.subarray(n3, 2 * n3));
          S.dt = X[2 * n3] - S.t;
          S.t = X[2 * n3];
          S.steps++;
          if (H >= S.H * 0.999) {
            if (k <= 3) S.H *= 1.5;
            else if (k >= 6) S.H *= 0.7;
          }
          return S.hit;
        }
      }
      const t = prev;
      prev = cur;
      cur = t;
    }
    S.H = H * 0.35;
  }
  if (!best) return S.hit;
  for (let i = 0; i < L; i++) if (!Number.isFinite(best[i])) return S.hit;
  S.x.set(best.subarray(0, n3));
  S.v.set(best.subarray(n3, 2 * n3));
  S.dt = best[2 * n3] - S.t;
  S.t = best[2 * n3];
  S.steps++;
  return S.hit;
}

/* ===== 4 次 Hermite（質量のある天体が 1 つ以下のとき）。質量 0 は試験粒子 ===== */

/** 力と加加速度。質量のある天体からだけ受ける。合体の半径に入った組があれば true */
function hForces(S: Sys, X: Float64Array, V: Float64Array, A: Float64Array, J: Float64Array): boolean {
  const { n, m, G, eps2: E2, mi, nm, rc, fx, sf, hasSf: hs } = S;
  let hit = false;
  for (let i = 0; i < n; i++) {
    const i3 = 3 * i,
      xi = X[i3],
      yi = X[i3 + 1],
      zi = X[i3 + 2],
      ui = V[i3],
      vi = V[i3 + 1],
      wi = V[i3 + 2],
      rci = rc[i],
      si = hs ? sf[i] : 0;
    let ax = 0,
      ay = 0,
      az = 0,
      jx = 0,
      jy = 0,
      jz = 0;
    if (!fx[i])
      for (let q = 0; q < nm; q++) {
        const k = mi[q];
        if (k === i) continue;
        const k3 = 3 * k,
          dx = X[k3] - xi,
          dy = X[k3 + 1] - yi,
          dz = X[k3 + 2] - zi,
          du = V[k3] - ui,
          dv = V[k3 + 1] - vi,
          dw = V[k3 + 2] - wi,
          r2 = dx * dx + dy * dy + dz * dz,
          rr = rci + rc[k],
          s2 = r2 + (hs ? pe2(E2, si, sf[k]) : E2);
        if (r2 < rr * rr) hit = true;
        if (s2 === 0) continue;
        const ri = 1 / Math.sqrt(s2),
          ri2 = ri * ri,
          mr3 = G * m[k] * ri * ri2,
          rv = 3 * (dx * du + dy * dv + dz * dw) * ri2;
        ax += mr3 * dx;
        ay += mr3 * dy;
        az += mr3 * dz;
        jx += mr3 * (du - rv * dx);
        jy += mr3 * (dv - rv * dy);
        jz += mr3 * (dw - rv * dz);
      }
    A[i3] = ax;
    A[i3 + 1] = ay;
    A[i3 + 2] = az;
    J[i3] = jx;
    J[i3 + 1] = jy;
    J[i3 + 2] = jz;
  }
  return hit;
}

/** Hermite の準備。初めの刻みは 0.01 |a| / |j| */
export function hInit(S: Sys): void {
  const n = S.n,
    n3 = 3 * n;
  S.a = need(S.a, n3);
  S.j = need(S.j, n3);
  S.xp = need(S.xp, n3);
  S.vp = need(S.vp, n3);
  S.a1 = need(S.a1, n3);
  S.j1 = need(S.j1, n3);
  massIdx(S);
  collRadii(S);
  hForces(S, S.x, S.v, S.a, S.j);
  let dt = S.dtMax;
  for (let i = 0; i < n; i++) {
    if (S.fx[i]) continue;
    const i3 = 3 * i,
      a = Math.hypot(S.a[i3], S.a[i3 + 1], S.a[i3 + 2]),
      j = Math.hypot(S.j[i3], S.j[i3 + 1], S.j[i3 + 2]);
    if (a > 0 && j > 0) dt = Math.min(dt, (0.01 * a) / j);
  }
  S.dt = dt;
}

/** 1 段: 予測 → 力 → 修正 を 2 回（P(EC)²）。刻みは全天体で共通にし、Aarseth の式で毎段決め直す。合体の半径に入れば true */
export function hStep(S: Sys): boolean {
  const { n, dt, fx, x, v, a, j, xp, vp, a1, j1 } = S;
  const h = dt / 2,
    c12 = (dt * dt) / 12,
    d2 = (dt * dt) / 2,
    d3 = (dt * dt * dt) / 6;
  for (let i = 0; i < n; i++) {
    const i3 = 3 * i;
    for (let c = 0; c < 3; c++) {
      const k = i3 + c;
      if (fx[i]) {
        xp[k] = x[k];
        vp[k] = v[k];
      } else {
        xp[k] = x[k] + v[k] * dt + a[k] * d2 + j[k] * d3;
        vp[k] = v[k] + a[k] * dt + j[k] * d2;
      }
    }
  }
  let hit = false;
  for (let it = 0; it < 2; it++) {
    hit = hForces(S, xp, vp, a1, j1) || hit;
    for (let i = 0; i < n; i++) {
      if (fx[i]) continue;
      const i3 = 3 * i;
      for (let c = 0; c < 3; c++) {
        const k = i3 + c,
          vn = v[k] + h * (a[k] + a1[k]) + c12 * (j[k] - j1[k]);
        xp[k] = x[k] + h * (v[k] + vn) + c12 * (a[k] - a1[k]);
        vp[k] = vn;
      }
    }
  }
  let dn = Math.min(2 * dt, S.dtMax);
  const eta = S.eta,
    i2 = 1 / (dt * dt),
    i3t = i2 / dt;
  for (let i = 0; i < n; i++) {
    if (fx[i]) continue;
    const b = 3 * i;
    let A = 0,
      Jj = 0,
      A2 = 0,
      A3 = 0;
    for (let c = 0; c < 3; c++) {
      const k = b + c,
        da = a[k] - a1[k],
        s3 = (12 * da + 6 * dt * (j[k] + j1[k])) * i3t,
        s2 = (-6 * da - dt * (4 * j[k] + 2 * j1[k])) * i2 + dt * s3;
      A += a1[k] * a1[k];
      Jj += j1[k] * j1[k];
      A2 += s2 * s2;
      A3 += s3 * s3;
    }
    A = Math.sqrt(A);
    Jj = Math.sqrt(Jj);
    A2 = Math.sqrt(A2);
    A3 = Math.sqrt(A3);
    const num = A * A2 + Jj * Jj,
      den = Jj * A3 + A2 * A2;
    if (num > 0 && den > 0) {
      const d = Math.sqrt((eta * num) / den);
      if (d < dn) dn = d;
    }
  }
  if (!(dn > 0)) dn = dt;
  S.x = xp;
  S.xp = x;
  S.v = vp;
  S.vp = v;
  S.a = a1;
  S.a1 = a;
  S.j = j1;
  S.j1 = j;
  S.t += dt;
  S.steps++;
  S.dt = dn;
  return hit;
}

/** 質量のある天体の運動と位置のエネルギーと、その和（全エネルギー）。対の和で厳密に数える */
export function energy(S: Sys): { K: number; W: number; E: number } {
  const { mi, nm, m, x, v, G, eps2: E2, sf, hasSf: hs } = S;
  let K = 0,
    W = 0;
  for (let q = 0; q < nm; q++) {
    const i = mi[q],
      b = 3 * i;
    if (!S.fx[i]) K += 0.5 * m[i] * (v[b] * v[b] + v[b + 1] * v[b + 1] + v[b + 2] * v[b + 2]);
    const xi = x[b],
      yi = x[b + 1],
      zi = x[b + 2],
      si = hs ? sf[i] : 0;
    let w = 0;
    for (let r = q + 1; r < nm; r++) {
      const k = mi[r],
        c = 3 * k,
        dx = x[c] - xi,
        dy = x[c + 1] - yi,
        dz = x[c + 2] - zi,
        s = dx * dx + dy * dy + dz * dz + (hs ? pe2(E2, si, sf[k]) : E2);
      if (s > 0) w += m[k] / Math.sqrt(s);
    }
    W -= G * m[i] * w;
  }
  return { K, W, E: K + W };
}

/* ===== 多数の天体: Barnes–Hut の八分木。葉は 8 体まで、32 体以下のまとまりごとに相互作用の表を作って使い回す =====
   開き角の判定は、まとまりの箱から重心までの距離が、重心から箱のいちばん遠い角までの距離 / θ より遠いとき近似する。
   自分を含む箱は近似しない。深さ 48 で止め、そこでは葉に何体でも入れる（同じ位置の天体も落とさない） */
const LEAF = 8,
  GRP = 32;

function grownI(a: Int32Array, cap: number): Int32Array {
  const b = new Int32Array(cap);
  b.set(a);
  return b;
}
function grownF(a: Float64Array, cap: number): Float64Array {
  const b = new Float64Array(cap);
  b.set(a);
  return b;
}
function grownU(a: Uint8Array, cap: number): Uint8Array {
  const b = new Uint8Array(cap);
  b.set(a);
  return b;
}

function treeGrow(T: Tree): void {
  const cap = T.cap * 2;
  T.lo = grownI(T.lo, cap);
  T.hi = grownI(T.hi, cap);
  T.c0 = grownI(T.c0, cap);
  T.grp = grownI(T.grp, cap);
  T.cx = grownF(T.cx, cap);
  T.cy = grownF(T.cy, cap);
  T.cz = grownF(T.cz, cap);
  T.h = grownF(T.h, cap);
  T.M = grownF(T.M, cap);
  T.px = grownF(T.px, cap);
  T.py = grownF(T.py, cap);
  T.pz = grownF(T.pz, cap);
  T.b2 = grownF(T.b2, cap);
  T.nc = grownU(T.nc, cap);
  T.dep = grownU(T.dep, cap);
  T.cap = cap;
}

function newTree(n: number): Tree {
  const cap = Math.max(64, n);
  return {
    n,
    cap,
    idx: new Int32Array(n),
    tmp: new Int32Array(n),
    lo: new Int32Array(cap),
    hi: new Int32Array(cap),
    cx: new Float64Array(cap),
    cy: new Float64Array(cap),
    cz: new Float64Array(cap),
    h: new Float64Array(cap),
    M: new Float64Array(cap),
    px: new Float64Array(cap),
    py: new Float64Array(cap),
    pz: new Float64Array(cap),
    b2: new Float64Array(cap),
    c0: new Int32Array(cap),
    nc: new Uint8Array(cap),
    grp: new Int32Array(cap),
    dep: new Uint8Array(cap),
    st: new Int32Array(4096),
    cl: new Float64Array(4 * 4096),
    pl: new Int32Array(8192),
    nn: 0,
    ng: 0,
  };
}

/** 位置 X で八分木を作る（S.tree に持ち、天体の数が変わるまで配列を使い回す） */
export function treeBuild(S: Sys, X: Float64Array): Tree {
  const n = S.n,
    m = S.m;
  let T = S.tree;
  if (!T || T.n !== n) {
    T = newTree(n);
    S.tree = T;
  }
  const idx = T.idx,
    tmp = T.tmp,
    cnt = new Int32Array(8),
    off = new Int32Array(8);
  for (let i = 0; i < n; i++) idx[i] = i;
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const b = 3 * i,
      x = X[b],
      y = X[b + 1],
      z = X[b + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  let nn = 1,
    ng = 0;
  T.cx[0] = (x0 + x1) / 2;
  T.cy[0] = (y0 + y1) / 2;
  T.cz[0] = (z0 + z1) / 2;
  T.h[0] = (Math.max(x1 - x0, y1 - y0, z1 - z0) / 2) * 1.0001 + 1e-300;
  T.lo[0] = 0;
  T.hi[0] = n;
  T.dep[0] = 0;
  if (n <= GRP) T.grp[ng++] = 0;
  for (let k = 0; k < nn; k++) {
    const s = T.lo[k],
      e = T.hi[k];
    T.nc[k] = 0;
    if (e - s <= LEAF || T.dep[k] >= 48) continue;
    const cx = T.cx[k],
      cy = T.cy[k],
      cz = T.cz[k];
    cnt.fill(0);
    for (let q = s; q < e; q++) {
      const b = 3 * idx[q];
      cnt[(X[b] > cx ? 1 : 0) | (X[b + 1] > cy ? 2 : 0) | (X[b + 2] > cz ? 4 : 0)]++;
    }
    let a = s;
    for (let o = 0; o < 8; o++) {
      off[o] = a;
      a += cnt[o];
    }
    for (let q = s; q < e; q++) {
      const i = idx[q],
        b = 3 * i;
      tmp[off[(X[b] > cx ? 1 : 0) | (X[b + 1] > cy ? 2 : 0) | (X[b + 2] > cz ? 4 : 0)]++] = i;
    }
    idx.set(tmp.subarray(s, e), s);
    const nh = T.h[k] / 2;
    let first = -1,
      c = 0;
    a = s;
    for (let o = 0; o < 8; o++) {
      if (!cnt[o]) continue;
      if (nn >= T.cap) treeGrow(T);
      const j = nn++;
      if (first < 0) first = j;
      c++;
      T.lo[j] = a;
      T.hi[j] = a + cnt[o];
      a += cnt[o];
      T.h[j] = nh;
      T.cx[j] = cx + (o & 1 ? nh : -nh);
      T.cy[j] = cy + (o & 2 ? nh : -nh);
      T.cz[j] = cz + (o & 4 ? nh : -nh);
      T.dep[j] = T.dep[k] + 1;
      if (cnt[o] <= GRP && e - s > GRP) T.grp[ng++] = j;
    }
    T.c0[k] = first;
    T.nc[k] = c;
  }
  for (let k = nn - 1; k >= 0; k--) {
    let M = 0,
      mx = 0,
      my = 0,
      mz = 0;
    if (!T.nc[k]) {
      for (let q = T.lo[k]; q < T.hi[k]; q++) {
        const i = idx[q],
          w = m[i];
        if (w > 0) {
          const b = 3 * i;
          M += w;
          mx += w * X[b];
          my += w * X[b + 1];
          mz += w * X[b + 2];
        }
      }
    } else {
      for (let j = T.c0[k], je = j + T.nc[k]; j < je; j++) {
        const w = T.M[j];
        if (w > 0) {
          M += w;
          mx += w * T.px[j];
          my += w * T.py[j];
          mz += w * T.pz[j];
        }
      }
    }
    T.M[k] = M;
    let px = T.cx[k],
      py = T.cy[k],
      pz = T.cz[k];
    if (M > 0) {
      px = mx / M;
      py = my / M;
      pz = mz / M;
    }
    T.px[k] = px;
    T.py[k] = py;
    T.pz[k] = pz;
    const h = T.h[k],
      ax = h + Math.abs(px - T.cx[k]),
      ay = h + Math.abs(py - T.cy[k]),
      az = h + Math.abs(pz - T.cz[k]);
    T.b2[k] = ax * ax + ay * ay + az * az;
  }
  T.nn = nn;
  T.ng = ng;
  return T;
}

/** まとまり g0〜g1 の天体の加速度。out には木の並びで書き、oi にその天体の番号を書く。書いた数を返す */
export function treeWalk(S: Sys, X: Float64Array, g0: number, g1: number, out: Float64Array, oi: Int32Array): number {
  const T = S.tree;
  if (!T) return 0;
  const { m, G, eps2: E2, fx, sf, hasSf: hs } = S,
    th2 = S.theta * S.theta,
    idx = T.idx;
  let st = T.st,
    cl = T.cl,
    pl = T.pl,
    w = 0;
  for (let g = g0; g < g1; g++) {
    const k0 = T.grp[g],
      s = T.lo[k0],
      e = T.hi[k0];
    let bx0 = Infinity,
      by0 = Infinity,
      bz0 = Infinity,
      bx1 = -Infinity,
      by1 = -Infinity,
      bz1 = -Infinity;
    for (let q = s; q < e; q++) {
      const b = 3 * idx[q],
        x = X[b],
        y = X[b + 1],
        z = X[b + 2];
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
      if (z < bz0) bz0 = z;
      if (z > bz1) bz1 = z;
    }
    let nc = 0,
      np = 0,
      sp = 0;
    st[sp++] = 0;
    while (sp > 0) {
      const k = st[--sp];
      if (!(T.M[k] > 0)) continue;
      const px = T.px[k],
        py = T.py[k],
        pz = T.pz[k];
      const dx = px < bx0 ? bx0 - px : px > bx1 ? px - bx1 : 0,
        dy = py < by0 ? by0 - py : py > by1 ? py - by1 : 0,
        dz = pz < bz0 ? bz0 - pz : pz > bz1 ? pz - bz1 : 0;
      if (T.b2[k] < th2 * (dx * dx + dy * dy + dz * dz)) {
        if (4 * nc + 4 > cl.length) {
          cl = grownF(cl, cl.length * 2);
          T.cl = cl;
        }
        cl[4 * nc] = px;
        cl[4 * nc + 1] = py;
        cl[4 * nc + 2] = pz;
        cl[4 * nc + 3] = T.M[k];
        nc++;
        continue;
      }
      if (!T.nc[k]) {
        for (let q = T.lo[k]; q < T.hi[k]; q++) {
          const j = idx[q];
          if (m[j] > 0) {
            if (np >= pl.length) {
              pl = grownI(pl, pl.length * 2);
              T.pl = pl;
            }
            pl[np++] = j;
          }
        }
        continue;
      }
      if (sp + 8 > st.length) {
        st = grownI(st, st.length * 2);
        T.st = st;
      }
      for (let j = T.c0[k], je = j + T.nc[k]; j < je; j++) st[sp++] = j;
    }
    for (let q = s; q < e; q++) {
      const i = idx[q],
        b = 3 * i,
        o = 3 * w;
      oi[w++] = i;
      if (fx[i]) {
        out[o] = 0;
        out[o + 1] = 0;
        out[o + 2] = 0;
        continue;
      }
      const xi = X[b],
        yi = X[b + 1],
        zi = X[b + 2],
        si = hs ? sf[i] : 0,
        ec = si > 0 ? Math.max(E2, si * si) : E2;
      let ax = 0,
        ay = 0,
        az = 0;
      for (let c = 0; c < nc; c++) {
        const c4 = 4 * c,
          ex = cl[c4] - xi,
          ey = cl[c4 + 1] - yi,
          ez = cl[c4 + 2] - zi,
          r2 = ex * ex + ey * ey + ez * ez + ec,
          ri = 1 / Math.sqrt(r2),
          f = G * cl[c4 + 3] * ri * ri * ri;
        ax += f * ex;
        ay += f * ey;
        az += f * ez;
      }
      for (let p = 0; p < np; p++) {
        const j = pl[p];
        if (j === i) continue;
        const c3 = 3 * j,
          ex = X[c3] - xi,
          ey = X[c3 + 1] - yi,
          ez = X[c3 + 2] - zi,
          r2 = ex * ex + ey * ey + ez * ez + (hs ? pe2(E2, si, sf[j]) : E2);
        if (r2 === 0) continue;
        const ri = 1 / Math.sqrt(r2),
          f = G * m[j] * ri * ri * ri;
        ax += f * ex;
        ay += f * ey;
        az += f * ez;
      }
      out[o] = ax;
      out[o + 1] = ay;
      out[o + 2] = az;
    }
  }
  return w;
}

/** 直接和の加速度（質量のある天体から受ける） */
export function directAcc(S: Sys, X: Float64Array, A: Float64Array): void {
  const { n, m, G, eps2: E2, mi, nm, fx, sf, hasSf: hs } = S;
  for (let i = 0; i < n; i++) {
    const b = 3 * i;
    let ax = 0,
      ay = 0,
      az = 0;
    if (!fx[i]) {
      const xi = X[b],
        yi = X[b + 1],
        zi = X[b + 2],
        si = hs ? sf[i] : 0;
      for (let q = 0; q < nm; q++) {
        const k = mi[q];
        if (k === i) continue;
        const c = 3 * k,
          dx = X[c] - xi,
          dy = X[c + 1] - yi,
          dz = X[c + 2] - zi,
          s = dx * dx + dy * dy + dz * dz + (hs ? pe2(E2, si, sf[k]) : E2);
        if (s === 0) continue;
        const ri = 1 / Math.sqrt(s),
          f = G * m[k] * ri * ri * ri;
        ax += f * dx;
        ay += f * dy;
        az += f * dz;
      }
    }
    A[b] = ax;
    A[b + 1] = ay;
    A[b + 2] = az;
  }
}

/** 木で全体の加速度（分担しないとき） */
export function treeAcc(S: Sys, X: Float64Array, A: Float64Array): void {
  const T = treeBuild(S, X),
    n = S.n;
  if (S.oi.length !== n) S.oi = new Int32Array(n);
  if (S.ab.length !== 3 * n) S.ab = new Float64Array(3 * n);
  const oi = S.oi,
    buf = S.ab,
    w = treeWalk(S, X, 0, T.ng, buf, oi);
  for (let q = 0; q < w; q++) {
    const i = oi[q];
    A[3 * i] = buf[3 * q];
    A[3 * i + 1] = buf[3 * q + 1];
    A[3 * i + 2] = buf[3 * q + 2];
  }
}

/* ===== 試験粒子: 質量のある天体の動きに従って進める（相手に力を返さない） =====
   区間ごとに質量のある天体の位置を両端の x・v から 3 次で補う（C は天体ごとに 12 個の係数）。
   粒子ごとに、いちばん近い相手の力学的な時間 × eta を超えない刻みに区間を等分し、Leapfrog（KDK）で進める */

/** 区間（長さ h）の 3 次の係数。区間の中の位置 s（0〜1）で x(s) = C0 + s (C1 + s (C2 + s C3)) */
export function segCoef(
  X0: Float64Array,
  V0: Float64Array,
  X1: Float64Array,
  V1: Float64Array,
  h: number,
  C: Float64Array,
): Float64Array {
  const nm = X0.length / 3;
  for (let k = 0; k < nm; k++)
    for (let c = 0; c < 3; c++) {
      const q = 3 * k + c,
        o = 12 * k + 4 * c,
        x0 = X0[q],
        x1 = X1[q],
        v0 = V0[q] * h,
        v1 = V1[q] * h;
      C[o] = x0;
      C[o + 1] = v0;
      C[o + 2] = 3 * (x1 - x0) - 2 * v0 - v1;
      C[o + 3] = 2 * (x0 - x1) + v0 + v1;
    }
  return C;
}

/** 区間 1 つ（長さと、質量のある天体の 3 次の係数） */
export interface Seg {
  h: number;
  C: Float64Array;
  hit: boolean;
}

/** 試験粒子を区間の並びに沿って進める。M は質量のある天体の質量と軟化。力を数えた回数を返す */
export function tpAdvance(
  segs: readonly Seg[],
  M: { m: Float64Array; sf: Float64Array },
  x: Float64Array,
  v: Float64Array,
  tsf: Float64Array | null,
  tfx: Uint8Array,
  G: number,
  E2: number,
  eta: number,
): number {
  const nm = M.m.length,
    msf = M.sf,
    cnt = tfx.length,
    mG = new Float64Array(nm),
    ms2 = new Float64Array(nm),
    A = new Float64Array(3);
  let hs = false;
  for (let k = 0; k < nm; k++) {
    mG[k] = G * M.m[k];
    ms2[k] = msf[k] * msf[k];
    if (msf[k] > 0) hs = true;
  }
  let evals = 0,
    C: Float64Array = new Float64Array(0);
  /* 区間の中の位置 sp（0〜1）での加速度を A に書く */
  const force = (xi: number, yi: number, zi: number, si2: number, sp: number): void => {
    let ax = 0,
      ay = 0,
      az = 0;
    for (let k = 0; k < nm; k++) {
      const g = mG[k];
      if (!(g > 0)) continue;
      const o = 12 * k;
      const dx = C[o] + sp * (C[o + 1] + sp * (C[o + 2] + sp * C[o + 3])) - xi,
        dy = C[o + 4] + sp * (C[o + 5] + sp * (C[o + 6] + sp * C[o + 7])) - yi,
        dz = C[o + 8] + sp * (C[o + 9] + sp * (C[o + 10] + sp * C[o + 11])) - zi;
      const s2 = dx * dx + dy * dy + dz * dz + (si2 > 0 || ms2[k] > 0 ? Math.max(E2, si2, ms2[k]) : E2);
      if (s2 === 0) continue;
      const ri = 1 / Math.sqrt(s2),
        f = g * ri * ri * ri;
      ax += f * dx;
      ay += f * dy;
      az += f * dz;
    }
    A[0] = ax;
    A[1] = ay;
    A[2] = az;
    evals++;
  };
  for (const sg of segs) {
    C = sg.C;
    const H = sg.h;
    for (let i = 0; i < cnt; i++) {
      if (tfx[i]) continue;
      const b = 3 * i;
      let xi = x[b],
        yi = x[b + 1],
        zi = x[b + 2],
        ux = v[b],
        uy = v[b + 1],
        uz = v[b + 2];
      const si = hs && tsf ? tsf[i] : 0,
        si2 = si * si;
      /* 刻み: 区間の初めの、相手ごとの √((r²+ε²)^1.5 / (G m)) のいちばん短いもの × eta */
      let tmin = Infinity;
      for (let k = 0; k < nm; k++) {
        const g = mG[k];
        if (!(g > 0)) continue;
        const o = 12 * k,
          dx = C[o] - xi,
          dy = C[o + 4] - yi,
          dz = C[o + 8] - zi,
          s2 = dx * dx + dy * dy + dz * dz + (si2 > 0 || ms2[k] > 0 ? Math.max(E2, si2, ms2[k]) : E2),
          t = Math.sqrt((s2 * Math.sqrt(s2)) / g);
        if (t < tmin) tmin = t;
      }
      let ns = tmin < Infinity ? Math.ceil(H / (eta * tmin)) : 1;
      ns = Math.max(1, Math.min(4096, ns));
      const h = H / ns,
        hh = h / 2,
        ds = 1 / ns;
      force(xi, yi, zi, si2, 0);
      for (let s = 1; s <= ns; s++) {
        ux += A[0] * hh;
        uy += A[1] * hh;
        uz += A[2] * hh;
        xi += ux * h;
        yi += uy * h;
        zi += uz * h;
        force(xi, yi, zi, si2, s * ds);
        ux += A[0] * hh;
        uy += A[1] * hh;
        uz += A[2] * hh;
      }
      x[b] = xi;
      x[b + 1] = yi;
      x[b + 2] = zi;
      v[b] = ux;
      v[b + 1] = uy;
      v[b + 2] = uz;
    }
  }
  return evals;
}

/* ===== 天体の並びの作り直しと合体 ===== */

/** keep の天体だけを残し、後ろに extra 体の空きを足す。作業域は捨てる */
export function resizeState(S: Sys, keep: readonly number[], extra: number): void {
  const n = keep.length + extra;
  const pick3 = (o: Float64Array): Float64Array => {
    const a = new Float64Array(3 * n);
    keep.forEach((i, q) => {
      a[3 * q] = o[3 * i];
      a[3 * q + 1] = o[3 * i + 1];
      a[3 * q + 2] = o[3 * i + 2];
    });
    return a;
  };
  const pick = <A extends Float64Array | Uint8Array | Int32Array>(o: A, mk: (n: number) => A): A => {
    const a = mk(n);
    keep.forEach((i, q) => {
      a[q] = o[i];
    });
    return a;
  };
  S.x = pick3(S.x);
  S.v = pick3(S.v);
  S.m = pick(S.m, (k) => new Float64Array(k));
  S.sf = pick(S.sf.length === S.n ? S.sf : new Float64Array(S.n), (k) => new Float64Array(k));
  S.fx = pick(S.fx, (k) => new Uint8Array(k));
  S.col = pick(S.col.length === S.n ? S.col : new Uint8Array(S.n), (k) => new Uint8Array(k));
  S.ps = pick(S.ps.length === S.n ? S.ps : new Uint8Array(S.n), (k) => new Uint8Array(k));
  S.ed = pick(S.ed.length === S.n ? S.ed : new Uint8Array(S.n), (k) => new Uint8Array(k));
  S.id = pick(S.id.length === S.n ? S.id : new Int32Array(S.n), (k) => new Int32Array(k));
  const nm = new Array<string>(n).fill('');
  keep.forEach((i, q) => {
    nm[q] = S.name[i] ?? '';
  });
  S.name = nm;
  S.n = n;
  S.a = F0;
  S.j = F0;
  S.xp = F0;
  S.vp = F0;
  S.a1 = F0;
  S.j1 = F0;
  S.rc = F0;
  S.tree = null;
  S.oi = I0;
  S.ab = F0;
}

/** i 番の天体を消す */
export function removeAt(S: Sys, i: number): void {
  const keep: number[] = [];
  for (let k = 0; k < S.n; k++) if (k !== i) keep.push(k);
  resizeState(S, keep, 0);
}

/** i 番の天体の合体の半径。合体するのは軟化のない質量のある天体だけなので、ほかは 0 */
export const collR = (S: Sys, i: number): number =>
  S.m[i] > 0 && !(S.eps2 > 0) && !(S.sf[i] > 0) ? S.rcol * Math.cbrt(S.m[i]) : 0;

/**
 * 近づきすぎた 2 体を合体させる（運動量を保つ）。軽いほうを重いほうへ入れる。
 * 見るのは軟化のない質量のある天体どうしだけ（質量 0 の星や軟化のある星はすり抜ける。どの方式でも同じ）。
 * 合体した回数を返す。消えた天体の id は S.rm に足す
 */
export function mergePass(S: Sys): number {
  let cnt = 0;
  for (let guard = 0; guard < 20; guard++) {
    let pair: [number, number] | null = null;
    massIdx(S);
    const cand: number[] = [];
    for (let q = 0; q < S.nm; q++) if (collR(S, S.mi[q]) > 0) cand.push(S.mi[q]);
    outer: for (let p = 0; p < cand.length; p++) {
      const i = cand[p];
      for (let q = p + 1; q < cand.length; q++) {
        const k = cand[q];
        const ri = collR(S, i),
          rk = collR(S, k),
          dx = S.x[3 * k] - S.x[3 * i],
          dy = S.x[3 * k + 1] - S.x[3 * i + 1],
          dz = S.x[3 * k + 2] - S.x[3 * i + 2];
        if (dx * dx + dy * dy + dz * dz <= (ri + rk) ** 2) {
          pair = [i, k];
          break outer;
        }
      }
    }
    if (!pair) break;
    let [i, k] = pair;
    if (S.m[i] > S.m[k]) [i, k] = [k, i];
    const mi = S.m[i],
      mk = S.m[k],
      M = mi + mk;
    if (M > 0)
      for (let c = 0; c < 3; c++) {
        S.x[3 * k + c] = (mi * S.x[3 * i + c] + mk * S.x[3 * k + c]) / M;
        S.v[3 * k + c] = (mi * S.v[3 * i + c] + mk * S.v[3 * k + c]) / M;
      }
    S.m[k] = M;
    S.fx[k] = S.fx[k] | S.fx[i];
    S.rm?.push(S.id[i]);
    removeAt(S, i);
    cnt++;
  }
  S.merges += cnt;
  return cnt;
}
