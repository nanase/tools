/**
 * 計算の範囲の外まで伝わる波。範囲の内側の圧力を与え、外へ広がる線形の波を粗い格子で解く。
 * 波の先が格子の端に近づいたら格子を 2 倍に広げ、天体の裏側まで追う。広げると格子は粗くなるが、
 * 波は伝わるほど幅が広がり弱まるので、粗くても形は保てる
 *
 * - 波は地表で跳ね返る。伝わる速さは深いほど速い（地圧で硬くなる）ので、波は地表へ向かって曲がる
 * - 波は衝突点を通る縦の軸のまわりに広がるとし、軸から離れるほど弱める。裏側では再び集まる
 */

import type { Body } from './sim-body';
import type { SimParams } from './types';

/** 圧力を 0–255 で表す範囲 [Pa]。対数で、下限が 1、上限が 255。小さい衝突の波も裏側まで残る下限にする */
export const WAVE_LO = 1;
export const WAVE_DECADES = 12;

/** 1 コマ分の波。格子は広がるので、コマごとに大きさを持つ */
export interface WaveFrame {
  nx: number;
  ny: number;
  /** 格子の幅と、左下の端の位置 [m] */
  dg: number;
  x0: number;
  y0: number;
  p: Uint8Array;
}

export function createWave(p: SimParams, body: Body) {
  const { D, R } = p,
    { T, dx, nyB, Rw, n, state, px, py, pOld, P0, cRef, Tg, sw, sb, time } = body,
    NXW = 320,
    NYW = 160,
    N = NXW * NYW,
    /* 天体がすべて収まる大きさ */
    full = 2.06 * R,
    /* 岩の計算の圧力を与えるのは、衝撃波が範囲を抜けるまで。急に切ると残った揺れが波になるので、少しずつ弱める */
    tPass = (0.8 * D) / cRef,
    tFree = 1.5 * tPass,
    /* 天体を横切る時間。c は地表と中心の間の代表の速さ */
    cMid = Math.sqrt((T.A + 4 * 0.375 * T.rho0 * p.g * R) / T.rho0),
    crossing = (2 * R) / cMid,
    tEnd = Math.max(1.5 * Tg, 2.6 * crossing),
    fx0 = Rw / 2 - sw * dx,
    fy0 = nyB * dx - sb * dx,
    P = new Float32Array(N),
    U = new Float32Array(N),
    V = new Float32Array(N),
    tmp = new Float32Array(N),
    sumP = new Float32Array(N),
    cnt = new Uint16Array(N),
    inside = new Uint8Array(N),
    force = new Uint8Array(N),
    /* 衝突地点のまわりの、残った揺れを吸収する所 */
    calm = new Uint8Array(N),
    /* 体積弾性率 × 時間刻み ÷ 格子の幅 と、軸からの距離による左右の面の重み */
    K = new Float32Array(N),
    wl = new Float32Array(NXW),
    wr = new Float32Array(NXW);
  /* 何回か 2 倍に広げると、ちょうど天体が収まる大きさから始める（クレーターの直径の 2〜4 倍） */
  let h = full / 2 ** Math.max(0, Math.ceil(Math.log2(full / (4 * D)))),
    dg = 0,
    x0 = 0,
    y0 = 0,
    dt = 0,
    damp = 1,
    calmK = 1,
    tw = 0;

  /** 格子の大きさ h に合わせて、格子ごとの値を求め直す */
  function layout(): void {
    dg = h / NYW;
    x0 = (-NXW / 2) * dg;
    y0 = -h;
    let cMax = cRef;
    for (let j = 0; j < NYW; j++)
      for (let i = 0; i < NXW; i++) {
        const x = x0 + (i + 0.5) * dg,
          y = y0 + (j + 0.5) * dg,
          id = j * NXW + i,
          d = R - Math.hypot(x, y + R);
        inside[id] = d > 0 ? 1 : 0;
        calm[id] = Math.hypot(x, y) < 1.3 * D ? 1 : 0;
        force[id] = Math.abs(x) < fx0 && y > -fy0 ? 1 : 0;
        const k = d > 0 ? T.A + 4 * T.rho0 * p.g * d * (1 - d / (2 * R)) : 0;
        K[id] = k;
        cMax = Math.max(cMax, Math.sqrt(k / T.rho0));
      }
    dt = (0.5 * dg) / cMax;
    for (let id = 0; id < N; id++) K[id] *= dt / dg;
    /* 軸の上では 0 にせず、左右の波がつながるようにする */
    const w = (x: number) => Math.hypot(x, 3 * dg);
    for (let i = 0; i < NXW; i++) {
      const c = w(x0 + (i + 0.5) * dg);
      wl[i] = w(x0 + i * dg) / c;
      wr[i] = w(x0 + (i + 1) * dg) / c;
    }
    damp = Math.exp((-0.9 * dt) / crossing);
    calmK = Math.exp((-dt * cRef) / (0.4 * D));
  }

  /** 縦横 2 つずつの格子を 1 つにまとめ、広げた格子の上の中央へ移す */
  function coarsen(a: Float32Array): void {
    tmp.fill(0);
    for (let j = 0; j < NYW; j += 2)
      for (let i = 0; i < NXW; i += 2) {
        const id = j * NXW + i;
        tmp[(NYW / 2 + j / 2) * NXW + NXW / 4 + i / 2] = (a[id] + a[id + 1] + a[id + NXW] + a[id + NXW + 1]) / 4;
      }
    a.set(tmp);
  }
  function grow(): void {
    coarsen(P);
    coarsen(U);
    coarsen(V);
    h *= 2;
    layout();
  }
  /** 波の先が格子の端に近づいたか */
  function nearEdge(): boolean {
    if (h > 0.99 * full) return false;
    let edge = 0,
      peak = 0;
    for (let j = 0; j < NYW; j++)
      for (let i = 0; i < NXW; i++) {
        const v = Math.abs(P[j * NXW + i]);
        if (v > peak) peak = v;
        if ((i < 8 || i >= NXW - 8 || j < 8) && v > edge) edge = v;
      }
    return edge > 0.003 * peak && peak > 0;
  }

  /** 岩の計算の圧力を格子に集める。地圧の揺れより小さい分は 0 へ寄せる */
  function gather(): void {
    sumP.fill(0);
    cnt.fill(0);
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0) continue;
      const i = Math.floor((px[q] - x0) / dg),
        j = Math.floor((py[q] - y0) / dg);
      if (i < 0 || j < 0 || i >= NXW || j >= NYW) continue;
      const id = j * NXW + i;
      const v = pOld[q] - P0[q],
        lim = 0.05 * P0[q];
      sumP[id] += v > lim ? v - lim : v < -lim ? v + lim : 0;
      cnt[id]++;
    }
  }

  function step(): void {
    const given = tw < tFree,
      ease = Math.max(0, Math.min(1, (tFree - tw) / (tFree - tPass))),
      k1 = dt / (T.rho0 * dg);
    if (given) gather();
    for (let j = 0; j < NYW; j++)
      for (let i = 0; i < NXW; i++) {
        const id = j * NXW + i;
        if (i + 1 < NXW) U[id] = (U[id] - k1 * (P[id + 1] - P[id])) * damp;
        if (j + 1 < NYW) V[id] = (V[id] - k1 * (P[id + NXW] - P[id])) * damp;
      }
    for (let j = 0; j < NYW; j++)
      for (let i = 0; i < NXW; i++) {
        const id = j * NXW + i;
        if (!inside[id]) P[id] = 0;
        else if (given && force[id]) P[id] = cnt[id] ? (sumP[id] / cnt[id]) * ease : 0;
        else P[id] -= K[id] * (wr[i] * U[id] - (i > 0 ? wl[i] * U[id - 1] : 0) + V[id] - (j > 0 ? V[id - NXW] : 0));
      }
    /* 格子の幅ほどの細かい揺れは、波の形ではなく粗さから来るので消す */
    for (let j = 1; j < NYW - 1; j++)
      for (let i = 1; i < NXW - 1; i++) {
        const id = j * NXW + i,
          p0 = P[id];
        let s = 0;
        for (const k of [id - 1, id + 1, id - NXW, id + NXW]) if (inside[k]) s += P[k] - p0;
        tmp[id] = inside[id] ? (p0 + 0.03 * s) * (!given && calm[id] ? calmK : 1) : 0;
      }
    for (let j = 1; j < NYW - 1; j++) for (let id = j * NXW + 1; id < (j + 1) * NXW - 1; id++) P[id] = tmp[id];
  }

  layout();
  /** 波を追うのは、天体を往復して弱まるまで */
  const live = (): boolean => time.t < tEnd;
  let count = 0;
  return {
    live,
    /** 波を追うのをやめる時刻 [s] */
    end: tEnd,
    /** 波が天体を横切る時間 [s] */
    crossing,
    levels(): WaveFrame {
      const a = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        const v = Math.abs(P[i]);
        if (v > WAVE_LO) a[i] = Math.min(255, 1 + (Math.log10(v / WAVE_LO) / WAVE_DECADES) * 254);
      }
      return { nx: NXW, ny: NYW, dg, x0, y0, p: a };
    },
    /** 今の時刻まで波を進める */
    advance(): void {
      while (live() && tw + dt <= time.t) {
        step();
        tw += dt;
        if (++count % 8 === 0 && nearEdge()) grow();
      }
    },
  };
}
