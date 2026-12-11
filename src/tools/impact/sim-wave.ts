/** 衝突の計算の、範囲の外まで伝える波: 範囲の内側の圧力を与え、外へ広がる線形の波を粗い格子で解く */

import type { Body } from './sim-body';
import type { SimParams } from './types';

export function createWave(p: SimParams, body: Body) {
  const { D, R } = p,
    { T, whole, dx, nyB, Rw, n, state, px, py, pOld, P0, cRef, Tg, sw, sb, time } = body;

  /* 範囲の外まで伝える波: 範囲の内側の圧力を与え、外へ広がる線形の波を解く */
  const WC = 3,
    dg = WC * dx,
    wave = whole
      ? null
      : (() => {
          const hx = Math.min(5 * D, 1.05 * R),
            hy = Math.min(5 * D, 2.05 * R),
            wnx = Math.ceil((2 * hx) / dg),
            wny = Math.ceil(hy / dg);
          return { nx: wnx, ny: wny, dg, x0: -hx, y0: -hy };
        })(),
    waveEnd = 1.5 * Tg,
    wn = wave ? wave.nx * wave.ny : 0,
    wp = new Float32Array(wn),
    wu = new Float32Array(wn),
    wv = new Float32Array(wn),
    wSum = new Float32Array(wn),
    wCnt = new Uint16Array(wn),
    wIn = new Uint8Array(wn),
    wForce = new Uint8Array(wn),
    wDamp = new Float32Array(wn),
    dtw = (0.45 * dg) / cRef;
  let tw = 0;
  if (wave) {
    const fx0 = Rw / 2 - sw * dx,
      fy0 = nyB * dx - sb * dx;
    for (let j = 0; j < wave.ny; j++) {
      for (let i = 0; i < wave.nx; i++) {
        const x = wave.x0 + (i + 0.5) * dg,
          y = wave.y0 + (j + 0.5) * dg,
          id = j * wave.nx + i,
          r = Math.hypot(x, y + R),
          dist = Math.max(Math.hypot(x, y), dg),
          edge = Math.min(i, wave.nx - 1 - i, wave.ny - 1 - j, j) / 16;
        wIn[id] = r < R ? 1 : 0;
        wForce[id] = Math.abs(x) < fx0 && y > -fy0 ? 1 : 0;
        /* 実際の球面波は平面の波より早く弱まるので、その差の分を減らす。外周は吸収する */
        wDamp[id] = Math.exp(-dtw * (cRef / (2 * dist) + (edge < 1 ? (1 - edge) ** 2 * (cRef / (4 * dg)) : 0)));
      }
    }
  }
  function waveStep(): void {
    if (!wave) return;
    const { nx: wx, ny: wy, x0: gx, y0: gy } = wave;
    wSum.fill(0);
    wCnt.fill(0);
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0) continue;
      const i = Math.floor((px[q] - gx) / dg),
        j = Math.floor((py[q] - gy) / dg);
      if (i < 0 || j < 0 || i >= wx || j >= wy) continue;
      const id = j * wx + i;
      wSum[id] += pOld[q] - P0[q];
      wCnt[id]++;
    }
    const k1 = dtw / (T.rho0 * dg),
      k2 = (dtw * T.rho0 * cRef * cRef) / dg;
    for (let j = 0; j < wy; j++) {
      for (let i = 0; i < wx; i++) {
        const id = j * wx + i;
        if (i + 1 < wx) wu[id] -= k1 * (wp[id + 1] - wp[id]);
        if (j + 1 < wy) wv[id] -= k1 * (wp[id + wx] - wp[id]);
      }
    }
    for (let j = 0; j < wy; j++) {
      for (let i = 0; i < wx; i++) {
        const id = j * wx + i;
        if (!wIn[id]) {
          wp[id] = 0;
          continue;
        }
        if (wForce[id]) {
          wp[id] = wCnt[id] ? wSum[id] / wCnt[id] : 0;
          continue;
        }
        const du = wu[id] - (i > 0 ? wu[id - 1] : 0),
          dv = wv[id] - (j > 0 ? wv[id - wx] : 0),
          dmp = wDamp[id];
        wp[id] = (wp[id] - k2 * (du + dv)) * dmp;
        wu[id] *= dmp;
        wv[id] *= dmp;
      }
    }
  }
  function waveLevels(): Uint8Array {
    const a = new Uint8Array(wn);
    for (let i = 0; i < wn; i++) {
      const over = Math.abs(wp[i]);
      a[i] = over > 3e7 ? Math.min(63, Math.round(((Math.log10(over) - 7.48) / 3) * 63)) : 0;
    }
    return a;
  }

  /** 波を追うのは、衝撃波が広がる間だけ */
  const live = (): boolean => !!wave && time.t < waveEnd;
  return {
    grid: wave,
    live,
    levels: waveLevels,
    /** 今の時刻まで波を進める */
    advance(): void {
      if (live()) {
        while (tw + dtw <= time.t) {
          waveStep();
          tw += dtw;
        }
      }
    },
  };
}
