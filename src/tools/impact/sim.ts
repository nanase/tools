/**
 * 天体の断面（平面ひずみ）の MLS-MPM。天体は円で、重力は中心を向く。岩は粒子で持ち、格子で力を解く。
 * 座標は衝突点が原点で、天体の中心は (0, −R)。小さい衝突では計算の範囲が天体の一部を切り取った形になる
 *
 * - 第 1 段階: Tillotson の状態方程式と人工粘性で衝撃波を解く
 * - 第 2 段階: 衝撃波が抜けたら熱の圧力を切り、掘削と崩壊を解く（時間刻みが 2 倍ほど大きくなる）
 * - 第 3 段階: 岩の動きが止まったら格子を止め、飛んでいる物だけ天体の重力と大気の抵抗で追う
 *
 * 粒子だけでは空を飛ぶ物が少ないので、Housen & Holsapple 2011 の式で放出する細かい噴出物を足す
 * （質量は持たず、地面に積もらない）
 *
 * 計算の範囲の外へ出た衝撃波は、粗い格子の線形の波で天体の裏側まで追う（圧力の表示だけに使い、岩は動かさない）
 *
 * 衝突が天体の大きさに近いときは、この計算の代わりに天体全体を解く（sim-globe.ts）
 *
 * ここは各部の組み立て・コマの詰め込み・段階の切り替えを受け持つ。粒子の用意は sim-body.ts、格子の 1 ステップは
 * sim-grid.ts、飛んでいる物は sim-air.ts、範囲の外の波は sim-wave.ts にある
 */

import { perfNow } from '@lib/num/clock';
import { createAir } from './sim-air';
import { createBody } from './sim-body';
import { createGlobe } from './sim-globe';
import { createGrid } from './sim-grid';
import { createWave } from './sim-wave';
import type { Sim, SimFrame, SimParams } from './types';

export function createSim(p: SimParams): Sim {
  const body = createBody(p);
  if (body.whole) return createGlobe(p, body);
  const { dx, nx, nyB, NX, x0, y0, Rw, n, px, py, vx, vy, J, state, band, coarse, depth, bandH, sw, sb } = body,
    { Tg, surf, top, speedHeat, heatOf, time } = body,
    air = createAir(p, body),
    grid = createGrid(p, body, air),
    wave = createWave(p, body),
    { D, g, R } = p,
    tMax = p.tMaxF * Tg,
    GM = g * R * R,
    /* 低い軌道の周期 */
    orbit = 2 * Math.PI * Math.sqrt(R ** 3 / GM),
    tEnd = p.tEnd ?? 10 * orbit,
    nFramesPerTg = p.dxN >= 140 ? 60 : p.dxN >= 100 ? 80 : 100,
    frameT = (k: number) => Tg * (k / nFramesPerTg) ** 2;

  let frameIdx = 0,
    nextF = 0,
    tFall = 0,
    tDone = 0,
    ended = false;

  function pack(): SimFrame {
    const xy = new Int16Array(n * 2),
      heat = new Uint8Array(n),
      pr = new Uint8Array(n),
      jv = new Uint8Array(n),
      q16 = 16 / dx,
      over = grid.overpressure();
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0) {
        xy[q * 2] = -32768;
        xy[q * 2 + 1] = -32768;
        continue;
      }
      const xq = Math.round(px[q] * q16),
        yq = Math.round(py[q] * q16);
      if (Math.abs(xq) > 32000 || Math.abs(yq) > 32000) {
        xy[q * 2] = -32768;
        continue;
      }
      xy[q * 2] = xq;
      xy[q * 2 + 1] = yq;
      /* 地面から飛び出している物は放出の速さの熱も持つ */
      heat[q] = J[q] > 1.5 ? Math.max(heatOf(q), speedHeat(vx[q] * vx[q] + vy[q] * vy[q])) : heatOf(q);
      pr[q] = over(q) | ((J[q] > 2 ? 1 : 0) << 6);
      jv[q] = Math.min(255, J[q] * 64);
    }
    const f: SimFrame = { t: time.t, base: false, xy, heat, pr, jv, surf: Float32Array.from(surf), ...air.list() };
    if (wave.live()) f.wave = wave.levels();
    return f;
  }

  /** 岩の動きが止まったので格子を止める。地面の上にある物は飛んでいる物として追う */
  function startFall(): void {
    grid.measure();
    const on = grid.rooted();
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0) continue;
      const i = Math.floor((px[q] + Rw / 2) / dx),
        /* 地面のない列では、つながりだけで決める */
        sf = i >= 0 && i < nx && surf[i] > -1e8 ? surf[i] : Infinity,
        id = Math.round((py[q] - y0) / dx) * NX + Math.round((px[q] - x0) / dx);
      if (!on[id] || py[q] > sf + 1.5 * dx || (J[q] > 2 && py[q] > sf - dx)) air.toBall(q);
    }
    top.set(surf);
    tFall = time.t;
    time.phase = 1;
    nextF = time.t * 1.02;
  }

  return {
    info: {
      n,
      nx,
      nyB,
      dx,
      Rw,
      D,
      Tg,
      bandH,
      R,
      band: band.slice(0, n),
      depth: depth.slice(0, n),
      fragPar: air.fragPar,
      coarse: coarse.slice(0, n),
      swW: sw * dx,
      swD: sb * dx,
      whole: false,
      waveEnd: wave.end,
      tPass: D / body.cRef,
    },
    tick(ms, emit) {
      const end = perfNow() + ms;
      while (!ended && perfNow() < end) {
        if (time.phase === 0) {
          grid.advance();
          wave.advance();
          if (grid.steps() % 8 === 0) grid.measure();
          if (time.t >= frameT(frameIdx)) {
            grid.measure();
            emit(pack());
            frameIdx++;
          }
          if (!Number.isFinite(grid.vmax()) || time.t >= tMax || grid.quiet() > 150) {
            startFall();
            emit(pack());
          }
          continue;
        }
        for (let i = 0; i < 40 && !ended; i++) {
          const dt = Math.max(0.01 * Tg, Math.min(0.003 * time.t, orbit / 200));
          air.move(dt);
          time.t += dt;
          wave.advance();
          if (time.t >= nextF) {
            const f: SimFrame = { t: time.t, base: true, ...air.list() };
            if (wave.live()) f.wave = wave.levels();
            emit(f);
            /* 波が天体を横切る間は、波の動きが見える間隔でコマを刻む */
            nextF = wave.live() ? Math.min(time.t * 1.04, time.t + wave.crossing / 60) : time.t * 1.04;
          }
          if (!tDone && air.fallen()) tDone = time.t;
          if (time.t >= tEnd || (air.cleared() && !wave.live())) {
            /* 残りは飛び去る物と軌道に残る物 */
            tDone ||= time.t;
            air.settle();
            emit({ t: time.t, base: true, ...air.list() });
            ended = true;
          }
        }
      }
      return ended;
    },
    result() {
      return {
        step: grid.steps(),
        t: time.t,
        tFall,
        tDone,
        surf: Float32Array.from(top),
        ...air.stats(),
      };
    },
  };
}
