/**
 * 衝突の計算の土台: 計算の範囲の大きさ、天体と衝突体の粒子の配列、地表の線、温度の表し方と、計算の進み（時刻と段階）。
 * grid・air・wave の各部がこれを共有する
 */

import { lcgNr } from '@lib/num/rng';
import { MATS } from './mats';
import type { SimParams } from './types';

/** 長方形と天体の円の重なりの面積（格子の細かさを決める） */
function overlapArea(W: number, depth: number, R: number): number {
  const N = 48;
  let c = 0;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N - 0.5) * W,
        y = -((j + 0.5) / N) * depth;
      if (x * x + (y + R) * (y + R) < R * R) c++;
    }
  }
  return (c / (N * N)) * W * depth;
}

export type Body = ReturnType<typeof createBody>;

export function createBody(p: SimParams) {
  const T = MATS[p.target],
    Q = MATS[p.impactor],
    { D, g, v, R } = p,
    Rp = p.Lc / 2,
    /* 衝突が天体の大きさに近づいたら、天体全体を計算する */
    whole = D > 0.8 * R,
    W0 = whole ? 2.3 * R : 2.4 * D,
    depth0 = whole ? 2.15 * R : 0.8 * D,
    /* 粒子の数がほぼ同じになる細かさ。天体より十分小さければ dx = D / dxN */
    dx = Math.sqrt(overlapArea(W0, depth0, R) / ((whole ? 1.104 : 1.92) * p.dxN * p.dxN)),
    nx = Math.ceil(W0 / dx),
    nyB = Math.ceil(depth0 / dx),
    nyT = Math.ceil(Math.max(0.25 * D, 3 * Rp + 4 * dx) / dx),
    pad = 3,
    NX = nx + 2 * pad,
    NY = nyB + nyT + 2 * pad,
    Rw = nx * dx,
    x0 = -Rw / 2 - pad * dx,
    y0 = -nyB * dx - pad * dx,
    ppc = 2,
    sub = dx / ppc,
    /* 細い衝突体でも粒子を保つ */
    sp = Math.min(sub, Rp / 1.5),
    est = nx * nyB * ppc * ppc + Math.ceil((Math.PI * Rp * Rp) / (sp * sp)) + 64,
    f64 = () => new Float64Array(est),
    px = f64(),
    py = f64(),
    vx = f64(),
    vy = f64(),
    C00 = f64(),
    C01 = f64(),
    C10 = f64(),
    C11 = f64(),
    mass = f64(),
    V0 = f64(),
    J = f64(),
    E = f64(),
    sxx = f64(),
    syy = f64(),
    sxy = f64(),
    szz = f64(),
    pOld = f64(),
    Poff = f64(),
    /* 初めの地圧と、その深さでの体積弾性率 */
    P0 = f64(),
    K = f64(),
    dmg = new Float32Array(est),
    vib = new Float32Array(est),
    mat = new Uint8Array(est),
    /* 0 格子の上、1 消えた、2 飛んでいる、4 蒸発、5 着地 */
    state = new Uint8Array(est),
    band = new Uint8Array(est),
    coarse = new Uint8Array(est),
    bandH = Math.max(Math.min(D, 2 * R) * 0.045, dx * 1.5);
  const rnd = lcgNr(12345);

  /* 天体と衝突体の粒子 */
  let n = 0;
  for (let j = 0; j < nyB * ppc; j++) {
    for (let i = 0; i < nx * ppc; i++) {
      const x = -Rw / 2 + (i + 0.5) * sub + (rnd() - 0.5) * 0.45 * sub,
        y = -(j + 0.5) * sub + (j > 0 ? (rnd() - 0.5) * 0.45 * sub : 0),
        d = R - Math.hypot(x, y + R) + sub * 0.5,
        /* クレーターから離れた所は動きが小さいので、粒子を 4 分の 1 にする */
        far = !whole && (Math.abs(x) > 0.85 * D || -y > 0.5 * D);
      if (far && (i % 2 !== 0 || j % 2 !== 0)) continue;
      if (d < 0 || n >= est) continue;
      const cell = far ? dx : sub;
      px[n] = x;
      py[n] = y;
      V0[n] = cell * cell;
      mass[n] = T.rho0 * cell * cell;
      coarse[n] = far ? 1 : 0;
      J[n] = 1;
      P0[n] = T.rho0 * g * d * (1 - d / (2 * R));
      K[n] = T.A + 4 * P0[n];
      band[n] = Math.floor(d / bandH) % 6;
      n++;
    }
  }
  const th = (p.thetaDeg * Math.PI) / 180,
    cth = Math.cos(th),
    yc = Rp + dx * 0.05,
    nr = Math.ceil(Rp / sp) + 1;
  for (let j = -nr; j < nr; j++) {
    for (let i = -nr; i < nr; i++) {
      const xr = (i + 0.5) * sp,
        yr = (j + 0.5) * sp;
      if (xr * xr + yr * yr > Rp * Rp || n >= est) continue;
      px[n] = xr;
      py[n] = yc + yr;
      V0[n] = sp * sp;
      mass[n] = Q.rho0 * sp * sp;
      J[n] = 1;
      K[n] = Q.A;
      vx[n] = v * cth;
      vy[n] = -v * Math.sin(th);
      mat[n] = 1;
      band[n] = 8;
      n++;
    }
  }

  const cRef = Math.sqrt(T.A / T.rho0),
    Tg = Math.sqrt(D / g),
    /* 波を吸収する層の幅（格子の数） */
    sw = Math.ceil(nx * 0.16),
    sb = Math.ceil(nyB * 0.25),
    surf = new Float32Array(nx),
    top = new Float32Array(nx),
    topFar = new Float32Array(800),
    /* 放出の速さに応じた衝撃の熱（温度の 0–255） */
    speedHeat = (sp2: number) => Math.min(255, (Math.min((1.5 * sp2) / 2 / T.cv, 3500) / 4000) * 255),
    heatOf = (q: number) => {
      const M = mat[q] ? Q : T;
      return Math.floor(Math.min(255, (E[q] / M.cv / 4000) * 255));
    },
    /* 時刻 [s] と段階（0 格子を動かす、1 飛んでいる物だけを追う） */
    time = { t: 0, phase: 0 };

  return {
    T,
    Q,
    Rp,
    whole,
    dx,
    nx,
    nyB,
    pad,
    NX,
    NY,
    Rw,
    x0,
    y0,
    est,
    n,
    px,
    py,
    vx,
    vy,
    C00,
    C01,
    C10,
    C11,
    mass,
    V0,
    J,
    E,
    sxx,
    syy,
    sxy,
    szz,
    pOld,
    Poff,
    P0,
    K,
    dmg,
    vib,
    mat,
    state,
    band,
    coarse,
    bandH,
    rnd,
    th,
    cth,
    cRef,
    Tg,
    sw,
    sb,
    surf,
    top,
    topFar,
    speedHeat,
    heatOf,
    time,
  };
}
