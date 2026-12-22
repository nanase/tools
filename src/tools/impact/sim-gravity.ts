/**
 * 天体全体を解くときの重力。岩の質量を粗い格子に集め、格子どうしの引力を足し合わせて、天体が動いても
 * ちぎれても、そのときの形に合う重力を求める
 *
 * 断面（2 次元）の引力は距離に反比例し、天体の中では球と同じく中心からの距離に比例する。外では球より
 * 弱まり方が遅いので、天体の半径より遠い所は 3 次元の引力（距離の 2 乗に反比例）に合わせて弱める
 */

import type { Body } from './sim-body';
import type { Grid } from './sim-grid';
import type { SimParams } from './types';

/** 粗い格子の幅（計算の格子の倍数） */
const CELLS = 3;

export function createGravity(p: SimParams, body: Body, grid: Grid) {
  const { g, R } = p,
    { dx, NX, NY, x0, y0, n, nBody, px, py, vx, vy, mass, state } = body,
    { gGx, gGy } = grid,
    H = CELLS * dx,
    wx = Math.ceil(NX / CELLS) + 2,
    wy = Math.ceil(NY / CELLS) + 2,
    cells = wx * wy,
    cm = new Float64Array(cells),
    cax = new Float64Array(cells),
    cay = new Float64Array(cells),
    /* 初めの天体で、式の重力と粗い格子の重力の差。地表の近くの粗さを補う */
    fixX = new Float32Array(cells),
    fixY = new Float32Array(cells),
    /* 節点どうしの引力の表 */
    kx = new Float64Array((2 * wx - 1) * (2 * wy - 1)),
    ky = new Float64Array(kx.length),
    kw = 2 * wx - 1,
    src = new Int32Array(cells);
  let M0 = 0;
  for (let q = 0; q < nBody; q++) M0 += mass[q];
  const G2 = (g * R) / M0;
  for (let j = 1 - wy; j < wy; j++)
    for (let i = 1 - wx; i < wx; i++) {
      const r2 = (i * i + j * j) * H * H,
        k = (j + wy - 1) * kw + i + wx - 1;
      if (r2 > 0) {
        kx[k] = (G2 * i * H) / r2;
        ky[k] = (G2 * j * H) / r2;
      }
    }

  /** 格子の上にある岩の質量・重心・平均の速度 */
  const sum = { m: M0, x: 0, y: -R, vx: 0, vy: 0 };

  function field(count: number): void {
    cm.fill(0);
    let M = 0,
      mx = 0,
      my = 0,
      ux = 0,
      uy = 0;
    for (let q = 0; q < count; q++) {
      if (state[q] !== 0) continue;
      const fx = (px[q] - x0) / H,
        fy = (py[q] - y0) / H,
        i = Math.floor(fx),
        j = Math.floor(fy),
        a = fx - i,
        b = fy - j,
        m = mass[q],
        id = j * wx + i;
      if (i < 0 || j < 0 || i + 1 >= wx || j + 1 >= wy) continue;
      cm[id] += m * (1 - a) * (1 - b);
      cm[id + 1] += m * a * (1 - b);
      cm[id + wx] += m * (1 - a) * b;
      cm[id + wx + 1] += m * a * b;
      M += m;
      mx += m * px[q];
      my += m * py[q];
      ux += m * vx[q];
      uy += m * vy[q];
    }
    sum.m = M;
    if (M > 0) {
      sum.x = mx / M;
      sum.y = my / M;
      sum.vx = ux / M;
      sum.vy = uy / M;
    }
    let ns = 0;
    for (let id = 0; id < cells; id++) if (cm[id] > 1e-6 * M0) src[ns++] = id;
    /* 岩のある節点とその隣だけで求める。ほかの節点には物がない */
    for (let j = 0; j < wy; j++)
      for (let i = 0; i < wx; i++) {
        const id = j * wx + i;
        let near = cm[id] > 0;
        for (let b = -1; b <= 1 && !near; b++)
          for (let a = -1; a <= 1 && !near; a++) {
            const x = i + a,
              y = j + b;
            near = x >= 0 && y >= 0 && x < wx && y < wy && cm[y * wx + x] > 0;
          }
        if (!near) {
          cax[id] = cay[id] = 0;
          continue;
        }
        let ax = 0,
          ay = 0;
        for (let k = 0; k < ns; k++) {
          const s = src[k],
            sj = (s / wx) | 0,
            t = (sj - j + wy - 1) * kw + (s - sj * wx) - i + wx - 1,
            m = cm[s];
          ax += m * kx[t];
          ay += m * ky[t];
        }
        const r = Math.hypot(x0 + i * H - sum.x, y0 + j * H - sum.y),
          far = r > R ? R / r : 1;
        cax[id] = ax * far;
        cay[id] = ay * far;
      }
  }

  field(nBody);
  for (let j = 0; j < wy; j++)
    for (let i = 0; i < wx; i++) {
      const id = j * wx + i,
        x = x0 + i * H,
        yr = y0 + j * H + R,
        r = Math.max(Math.hypot(x, yr), 1),
        gr = r < R ? (g * r) / R : (g * R * R) / (r * r);
      if (cax[id] === 0 && cay[id] === 0) continue;
      fixX[id] = (-gr * x) / r - cax[id];
      fixY[id] = (-gr * yr) / r - cay[id];
    }

  return {
    sum,
    M0,
    /** 今の岩の並びから重力を求め直し、計算の格子の節点へ渡す */
    update(): void {
      field(n);
      const w = Math.min(1, sum.m / M0);
      for (let j = 0; j < NY; j++) {
        const cj = (j / CELLS) | 0,
          b = j / CELLS - cj;
        for (let i = 0; i < NX; i++) {
          const ci = (i / CELLS) | 0,
            a = i / CELLS - ci,
            c = cj * wx + ci,
            w00 = (1 - a) * (1 - b),
            w10 = a * (1 - b),
            w01 = (1 - a) * b,
            w11 = a * b,
            id = j * NX + i;
          gGx[id] =
            w00 * (cax[c] + w * fixX[c]) +
            w10 * (cax[c + 1] + w * fixX[c + 1]) +
            w01 * (cax[c + wx] + w * fixX[c + wx]) +
            w11 * (cax[c + wx + 1] + w * fixX[c + wx + 1]);
          gGy[id] =
            w00 * (cay[c] + w * fixY[c]) +
            w10 * (cay[c + 1] + w * fixY[c + 1]) +
            w01 * (cay[c + wx] + w * fixY[c + wx]) +
            w11 * (cay[c + wx + 1] + w * fixY[c + wx + 1]);
        }
      }
    },
  };
}
