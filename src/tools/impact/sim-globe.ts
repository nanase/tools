/**
 * 天体全体を解く計算。衝突が天体の大きさに近いときに使う。sim.ts と同じ格子（sim-grid.ts）で岩を解き、
 * 重力は岩の並びから求め直す（sim-gravity.ts）。天体は動き、ちぎれ、集まり直す
 *
 * - 第 1 段階: 岩を格子で解く。格子から出た岩は、残った質量の引力で飛び続け、戻れば格子に戻す
 * - 第 2 段階: 岩の動きが止まったら、いちばん大きいかたまりを残った天体とし、ほかを飛んでいる物として追う。
 *   残った天体は自転だけを続ける
 *
 * 図の中心は、残っている岩とともに動く。細かい噴出物は、ばらけた岩のそばから同じ速度で放す。穴が天体より
 * 小さいときは、文献の式の噴出物も地表から放す
 */

import { perfNow } from '@lib/num/clock';
import type { Body } from './sim-body';
import { lawEjecta } from './sim-ejecta';
import { createGravity } from './sim-gravity';
import { createGrid } from './sim-grid';
import type { Sim, SimFrame, SimParams } from './types';

/** ばらけた岩 1 つから放す細かい噴出物の数 */
const FRAGS = 2;
/** 残った天体の輪郭を測る向きの数 */
const ARC = 360;

export function createGlobe(p: SimParams, body: Body): Sim {
  const { g, R, airRho, atmH } = p,
    { T, dx, nx, nyB, NX, NY, x0, y0, Rw, n, px, py, vx, vy, C00, C01, C10, C11, mass, J } = body,
    { state, band, coarse, depth, bandH, rnd, Tg, speedHeat, heatOf, time } = body,
    /* 文献の式の噴出物は、番号をばらけた岩の分のあとに続ける */
    law = p.ej.Rc < R ? lawEjecta(p, body) : [],
    NL = n * FRAGS,
    NF = NL + law.length,
    ballHeat = new Uint8Array(n),
    loose = new Uint8Array(n),
    /* 細かい噴出物（座標は粒子と同じ）。番号は、もとの粒子の番号で決まる */
    fx = new Float64Array(NF),
    fy = new Float64Array(NF),
    fvx = new Float64Array(NF),
    fvy = new Float64Array(NF),
    fst = new Uint8Array(NF),
    fragPar = Int32Array.from({ length: NF }, (_, k) => (k < NL ? Math.floor(k / FRAGS) : law[k - NL].q)),
    flying: number[] = [],
    fHeat = new Uint8Array(NF),
    /* 表示する温度。岩のエネルギーには地圧で伸び縮みした分も入り、天体が揺れるたびに上下するので、ならして使う */
    warm = new Float32Array(n),
    ejS = Math.max(R / 300, 0.5);
  let escM = 0,
    launched = 0,
    pend: number[] = [];

  const grid = createGrid(p, body, { toBall, move }),
    { gm, gGx, gGy } = grid,
    gravity = createGravity(p, body, grid),
    { sum } = gravity;

  /* 全体の重心が止まって見える速度にする */
  let Mt = 0;
  {
    let ux = 0,
      uy = 0;
    for (let q = 0; q < n; q++) {
      Mt += mass[q];
      ux += mass[q] * vx[q];
      uy += mass[q] * vy[q];
    }
    for (let q = 0; q < n; q++) {
      vx[q] -= ux / Mt;
      vy[q] -= uy / Mt;
    }
  }

  /* 残った天体: 中心・質量・自転・輪郭（向きごとの半径） */
  const main = { x: 0, y: -R, m: 0, w: 0, rot: 0 },
    edge = new Float32Array(ARC);

  function toBall(q: number): void {
    ballHeat[q] = warm[q];
    state[q] = 2;
  }
  /** 位置 (x, y) の節点の番号。格子の外は −1 */
  const node = (x: number, y: number): number => {
    const i = Math.round((x - x0) / dx),
      j = Math.round((y - y0) / dx);
    return i < 4 || j < 4 || i > NX - 5 || j > NY - 5 ? -1 : j * NX + i;
  };
  const dense = 0.5 * T.rho0 * dx * dx;

  /** 1 つの物を進め、新しい位置と速度を pos に置く。戻り値は残った岩に対する力学的エネルギー */
  const pos = { x: 0, y: 0, ux: 0, uy: 0 };
  function fly(x: number, y: number, ux: number, uy: number, dt: number): number {
    const falling = time.phase === 1,
      cx = falling ? main.x : sum.x,
      cy = falling ? main.y : sum.y,
      GM = g * R * R * ((falling ? main.m : sum.m) / gravity.M0),
      ex = x - cx,
      ey = y - cy,
      r2 = Math.max(ex * ex + ey * ey, 0.04 * R * R),
      r = Math.sqrt(r2),
      id = falling ? -1 : node(x, y);
    /* 格子の中では岩と同じ重力を使う */
    if (id >= 0 && (gGx[id] !== 0 || gGy[id] !== 0)) {
      ux += gGx[id] * dt;
      uy += gGy[id] * dt;
    } else {
      ux -= ((GM * ex) / (r2 * r)) * dt;
      uy -= ((GM * ey) / (r2 * r)) * dt;
    }
    if (airRho > 0 && r - R < atmH * 20 && r > R) {
      const f = 1 / (1 + ((0.75 * airRho * Math.exp(-(r - R) / atmH) * Math.hypot(ux, uy)) / (2700 * ejS)) * dt);
      ux *= f;
      uy *= f;
    }
    pos.x = x + ux * dt;
    pos.y = y + uy * dt;
    pos.ux = ux;
    pos.uy = uy;
    const vcx = falling ? 0 : sum.vx,
      vcy = falling ? 0 : sum.vy;
    return ((ux - vcx) ** 2 + (uy - vcy) ** 2) / 2 - GM / r;
  }
  /** 残った天体の中に入ったか */
  function hit(x: number, y: number): boolean {
    if (time.phase === 0) {
      const id = node(x, y);
      return id >= 0 && gm[id] > dense;
    }
    if (main.m === 0) return false;
    const ex = x - main.x,
      ey = y - main.y,
      a = Math.atan2(ex, ey) - main.rot;
    return Math.hypot(ex, ey) <= edge[Math.floor((((a / (2 * Math.PI)) % 1) + 1) * ARC) % ARC];
  }
  /** 着いた位置を、自転を戻した向きで残す */
  function settleAt(id: number, x: number, y: number, h: number): void {
    const c = Math.cos(main.rot),
      s = Math.sin(main.rot),
      ex = x - main.x,
      ey = y - main.y;
    pend.push(id, main.x + ex * c - ey * s, main.y + ex * s + ey * c, h);
  }

  /** 放出の時刻が来た式の噴出物を、もとの地表から放す */
  function launch(): void {
    for (; launched < law.length && law[launched].t <= time.t; launched++) {
      const e = law[launched],
        k = NL + launched,
        a = e.s / R,
        sa = Math.sin(a),
        ca = Math.cos(a);
      flying.push(k);
      fx[k] = sum.x + (R + 2 * dx) * sa;
      fy[k] = sum.y + (R + 2 * dx) * ca;
      fvx[k] = sum.vx + e.vt * ca + e.vr * sa;
      fvy[k] = sum.vy - e.vt * sa + e.vr * ca;
      fHeat[k] = e.hot;
      fst[k] = 1;
    }
  }

  let bound = 0,
    aloft = 0;
  function move(dt: number): void {
    bound = 0;
    aloft = 0;
    launch();
    for (let q = 0; q < n; q++) {
      if (state[q] === 0) {
        if (time.phase === 0 && J[q] > 2 && !loose[q]) release(q);
        continue;
      }
      if (state[q] !== 2) continue;
      if (!loose[q]) release(q);
      const e = fly(px[q], py[q], vx[q], vy[q], dt);
      px[q] = pos.x;
      py[q] = pos.y;
      vx[q] = pos.ux;
      vy[q] = pos.uy;
      if (Math.hypot(pos.x, pos.y + R) > 200 * R) {
        state[q] = 1;
        escM += mass[q];
      } else if (time.phase === 0) {
        const i = (pos.x - x0) / dx,
          j = (pos.y - y0) / dx;
        if (i > 7 && j > 7 && i < NX - 8 && j < NY - 8) {
          C00[q] = C01[q] = C10[q] = C11[q] = 0;
          state[q] = 0;
          continue;
        }
      } else if (hit(pos.x, pos.y)) {
        settleAt(q, pos.x, pos.y, ballHeat[q]);
        state[q] = 5;
        continue;
      }
      aloft++;
      if (e < 0) bound++;
    }
    for (let i = flying.length - 1; i >= 0; i--) {
      const k = flying[i];
      fly(fx[k], fy[k], fvx[k], fvy[k], dt);
      fx[k] = pos.x;
      fy[k] = pos.y;
      fvx[k] = pos.ux;
      fvy[k] = pos.uy;
      if (Math.hypot(pos.x, pos.y + R) > 200 * R) fst[k] = 0;
      else if (hit(pos.x, pos.y)) {
        /* 岩がまだ動いている間に戻った物は、岩に混ざって見えなくなる */
        fst[k] = 2;
        if (time.phase === 1) settleAt(n + k, pos.x, pos.y, fHeat[k]);
      }
      if (fst[k] !== 1) {
        flying[i] = flying[flying.length - 1];
        flying.pop();
      }
    }
  }
  /** ばらけた岩のそばから、細かい噴出物を同じ速度で放す */
  function release(q: number): void {
    loose[q] = 1;
    const sp = 0.06 * Math.hypot(vx[q] - sum.vx, vy[q] - sum.vy);
    for (let k = q * FRAGS; k < (q + 1) * FRAGS; k++) {
      flying.push(k);
      fx[k] = px[q] + (rnd() - 0.5) * 1.6 * dx;
      fy[k] = py[q] + (rnd() - 0.5) * 1.6 * dx;
      fvx[k] = vx[q] + (rnd() - 0.5) * 2 * sp;
      fvy[k] = vy[q] + (rnd() - 0.5) * 2 * sp;
      fHeat[k] = Math.max(warm[q], speedHeat(sp * sp));
      fst[k] = 1;
    }
  }

  /* 全体の重心の位置と速度。初めの重心は動かないので、図の中心に合わせて足した速度だけで決まる */
  const com = { x: 0, y: 0, ux: 0, uy: 0 },
    /* 追っているかたまりの中心 */
    ctr = { x: 0, y: -R };
  for (let q = 0; q < n; q++) {
    com.x += (mass[q] * px[q]) / Mt;
    com.y += (mass[q] * (py[q] + R)) / Mt;
  }
  /** 図の中心を、残っている岩の動きに合わせる。すべての物に同じ速度を足すので、計算は変わらない */
  function follow(dt: number): void {
    com.x += com.ux * dt;
    com.y += com.uy * dt;
    /* 前の中心のまわりにある岩の重心を追う。天体の大部分が残っていなければ、全体の重心を追う */
    let m = 0,
      ux = 0,
      uy = 0,
      sx = 0,
      sy = 0;
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0 || J[q] > 1.5 || Math.hypot(px[q] - ctr.x, py[q] - ctr.y) > 1.15 * R) continue;
      m += mass[q];
      ux += mass[q] * vx[q];
      uy += mass[q] * vy[q];
      sx += mass[q] * px[q];
      sy += mass[q] * (py[q] + R);
    }
    const tau = 0.25 * Tg,
      k = Math.min(1, dt / tau),
      w = Math.max(0, Math.min(1, (m / Mt - 0.55) / 0.2)),
      im = m > 0 ? w / m : 0,
      dux = -(ux * im + com.ux * (1 - w) + (0.5 * (sx * im + com.x * (1 - w))) / tau) * k,
      duy = -(uy * im + com.uy * (1 - w) + (0.5 * (sy * im + com.y * (1 - w))) / tau) * k;
    if (m > 0) {
      ctr.x = sx / m;
      ctr.y = sy / m - R;
    }
    com.ux += dux;
    com.uy += duy;
    for (let q = 0; q < n; q++) {
      vx[q] += dux;
      vy[q] += duy;
    }
    for (const k of flying) {
      fvx[k] += dux;
      fvy[k] += duy;
    }
  }

  /** つながった岩のかたまりに分ける。節点ごとのかたまりの番号と、かたまりごとの質量を返す */
  function clumps(): { of: Int32Array; m: number[] } {
    const of = new Int32Array(NX * NY).fill(-1),
      m: number[] = [],
      lim = 0.45 * T.rho0 * dx * dx,
      stack: number[] = [];
    for (let s = 0; s < of.length; s++) {
      if (of[s] >= 0 || gm[s] < lim) continue;
      let t = 0;
      const c = m.length;
      stack.push(s);
      of[s] = c;
      while (stack.length) {
        const id = stack.pop() as number;
        t += gm[id];
        for (const d of [1, -1, NX, -NX]) {
          const k = id + d;
          if (k >= 0 && k < of.length && of[k] < 0 && gm[k] >= lim) {
            of[k] = c;
            stack.push(k);
          }
        }
      }
      m.push(t);
    }
    return { of, m };
  }

  let tFall = 0,
    tDone = 0;
  /** 岩の動きが止まったので格子を止める。いちばん大きいかたまりを残し、ほかは飛んでいる物にする */
  function startFall(): void {
    const { of, m } = clumps();
    let big = 0;
    for (let c = 1; c < m.length; c++) if (m[c] > m[big]) big = c;
    /* 天体と呼べるほどのかたまりがなければ、全部が飛び散ったとする */
    const alive = m.length > 0 && m[big] > 0.03 * gravity.M0,
      group = new Int32Array(n).fill(-1),
      acc = m.map(() => [0, 0, 0, 0, 0]);
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0) continue;
      const id = node(px[q], py[q]),
        c = id < 0 ? -1 : of[id];
      group[q] = c;
      if (c < 0) continue;
      const a = acc[c];
      a[0] += mass[q];
      a[1] += mass[q] * vx[q];
      a[2] += mass[q] * vy[q];
      a[3] += mass[q] * px[q];
      a[4] += mass[q] * py[q];
    }
    if (alive) {
      const a = acc[big];
      main.m = a[0];
      main.x = a[3] / a[0];
      main.y = a[4] / a[0];
      const ux = a[1] / a[0],
        uy = a[2] / a[0];
      let L = 0,
        I = 0;
      for (let q = 0; q < n; q++) {
        if (group[q] !== big || state[q] !== 0) continue;
        const ex = px[q] - main.x,
          ey = py[q] - main.y,
          k = Math.floor((Math.atan2(ex, ey) / (2 * Math.PI) + 1) * ARC) % ARC;
        L += mass[q] * (ey * (vx[q] - ux) - ex * (vy[q] - uy));
        I += mass[q] * (ex * ex + ey * ey);
        edge[k] = Math.max(edge[k], Math.hypot(ex, ey) + 0.3 * dx);
      }
      /* 向きは上から時計回りを正とする */
      main.w = I > 0 ? L / I : 0;
      for (let k = 0; k < ARC; k++) if (edge[k] === 0) edge[k] = edge[(k + ARC - 1) % ARC];
      for (let q = 0; q < n; q++) {
        vx[q] -= ux;
        vy[q] -= uy;
      }
      for (const k of flying) {
        fvx[k] -= ux;
        fvy[k] -= uy;
      }
      for (const b of acc) {
        b[1] -= b[0] * ux;
        b[2] -= b[0] * uy;
      }
    }
    for (let q = 0; q < n; q++) {
      const c = group[q];
      if (state[q] !== 0 || (alive && c === big)) continue;
      /* 小さなかたまりは、ばらけないようにそろって動かす */
      if (c >= 0 && acc[c][0] > 0.002 * gravity.M0) {
        vx[q] = acc[c][1] / acc[c][0];
        vy[q] = acc[c][2] / acc[c][0];
        loose[q] = 1;
      }
      toBall(q);
    }
    tFall = time.t;
    time.phase = 1;
  }

  let tPack = 0;
  function pack(): SimFrame {
    /* 衝撃の熱が遅れて見えないよう、初めは短い時間でならす */
    const mix = 1 - Math.exp(-(time.t - tPack) / Math.min(2 * Tg, Math.max(0.01 * Tg, 0.5 * time.t)));
    tPack = time.t;
    const xy = new Int16Array(n * 2),
      heat = new Uint8Array(n),
      pr = new Uint8Array(n),
      jv = new Uint8Array(n),
      q16 = 16 / dx;
    const over = grid.overpressure();
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0) {
        xy[q * 2] = xy[q * 2 + 1] = -32768;
        continue;
      }
      xy[q * 2] = Math.round(px[q] * q16);
      xy[q * 2 + 1] = Math.round(py[q] * q16);
      warm[q] += (heatOf(q) - warm[q]) * mix;
      heat[q] = warm[q];
      /* まわりに岩が少ない物だけを破片とみなす。岩の中の熱い物は、ふくらんでいても岩として描く */
      const chip = J[q] > 1.5 && gm[Math.round((py[q] - y0) / dx) * NX + Math.round((px[q] - x0) / dx)] < dense;
      pr[q] = over(q) | (chip ? 64 : 0);
      jv[q] = Math.min(255, J[q] * 64);
    }
    return { t: time.t, base: false, xy, heat, pr, jv, ...airList() };
  }
  function airList(): { air: Float32Array; land: Float32Array } {
    const a: number[] = [];
    for (let q = 0; q < n; q++) if (state[q] === 2) a.push(q, px[q], py[q], 1, ballHeat[q]);
    for (let k = 0; k < NF; k++) if (fst[k] === 1) a.push(n + k, fx[k], fy[k], 1, fHeat[k]);
    const land = Float32Array.from(pend);
    pend = [];
    return { air: Float32Array.from(a), land };
  }

  const orbit = 2 * Math.PI * Math.sqrt(R / g),
    tEnd = p.tEnd ?? 10 * orbit,
    tMax = Math.min(p.tMaxF * Tg, tEnd),
    perTg = p.dxN >= 140 ? 60 : 80,
    frameT = (k: number) => Tg * (k / perTg) ** 2;
  let frameIdx = 0,
    nextF = 0,
    ended = false,
    tGrav = 0,
    peak = 0,
    tPeak = 0,
    quiet = 0,
    gone = false;

  /** 残った岩が、自転を除いてほとんど動いていないか。ばらけた岩の量の最大の時刻も記録する */
  function survey(): void {
    let m = 0,
      L = 0,
      I = 0,
      ke = 0,
      /* 格子の上でばらけている岩と、それに飛んでいる物を足した量 */
      apart = 0,
      up = 0;
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0 || J[q] > 1.5) {
        up += mass[q];
        if (state[q] === 0) apart += mass[q];
        continue;
      }
      const ex = px[q] - sum.x,
        ey = py[q] - sum.y,
        ux = vx[q] - sum.vx,
        uy = vy[q] - sum.vy;
      m += mass[q];
      L += mass[q] * (ey * ux - ex * uy);
      I += mass[q] * (ex * ex + ey * ey);
      ke += mass[q] * (ux * ux + uy * uy);
    }
    if (up > peak) {
      peak = up;
      tPeak = time.t;
    }
    /* 天体の弱い揺れはなかなか止まらないので、時間がたつほど大きめの揺れも止まったとみなす */
    const lim = 0.012 + 0.028 * Math.max(0, Math.min(1, (time.t / Tg - 3) / 3)),
      still = m > 0.5 * sum.m && Math.sqrt(Math.max(ke - (L * L) / Math.max(I, 1), 0) / m) < lim * Math.sqrt(g * R);
    /* まとまった岩がほとんどなくなったら、天体は壊れたとする */
    gone = time.t > Tg && m < 0.03 * Mt;
    quiet = still && apart < 0.06 * Mt ? quiet + 1 : 0;
  }

  /** 残った天体から飛び去る物と、まわりを回る物の質量 */
  function outcome(): { esc: number; orbit: number } {
    let esc = escM,
      orb = 0;
    const GM = (g * R * R * main.m) / gravity.M0;
    for (let q = 0; q < n; q++) {
      if (state[q] !== 2) continue;
      const r = Math.hypot(px[q] - main.x, py[q] - main.y);
      if ((vx[q] ** 2 + vy[q] ** 2) / 2 - GM / r > 0) esc += mass[q];
      else orb += mass[q];
    }
    return { esc: esc / Mt, orbit: orb / Mt };
  }

  /** 残った天体の、初めの半径からの高さを、衝突点からの道のりの順に並べる */
  function outline(): Float32Array {
    const s = new Float32Array(ARC).fill(-1e9);
    if (main.m === 0) return s;
    let mean = 0;
    for (let k = 0; k < ARC; k++) mean += edge[k] / ARC;
    for (let k = 0; k < ARC; k++) s[k] = edge[(k + ARC / 2) % ARC] - mean;
    return s;
  }

  return {
    info: {
      n,
      nx,
      nyB,
      dx,
      Rw,
      D: p.D,
      Tg,
      bandH,
      R,
      band: band.slice(0, n),
      depth: depth.slice(0, n),
      fragPar,
      coarse: coarse.slice(0, n),
      swW: 0,
      swD: 0,
      whole: true,
      waveEnd: 0,
      tPass: (2 * R) / Math.sqrt((T.A + 1.5 * T.rho0 * g * R) / T.rho0),
    },
    tick(ms, emit) {
      const end = perfNow() + ms;
      while (!ended && perfNow() < end) {
        if (time.phase === 0) {
          if (grid.steps() % (time.t < Tg ? 10 : 16) === 0) {
            gravity.update();
            follow(time.t - tGrav);
            tGrav = time.t;
          }
          grid.advance();
          if (grid.steps() % 40 === 0) survey();
          if (time.t >= frameT(frameIdx)) {
            emit(pack());
            frameIdx++;
          }
          if (!Number.isFinite(grid.vmax()) || time.t >= tMax || gone || (quiet > 5 && time.t > 1.5 * tPeak)) {
            startFall();
            emit(pack());
            nextF = time.t * 1.02;
          }
          continue;
        }
        for (let i = 0; i < 40 && !ended; i++) {
          const dt = Math.min(0.003 * time.t, orbit / 300);
          move(dt);
          time.t += dt;
          main.rot += main.w * dt;
          if (time.t >= nextF) {
            emit({ t: time.t, base: true, rot: main.rot, cx: main.x, cy: main.y, ...airList() });
            nextF = Math.min(time.t * 1.04, time.t + orbit / 16);
          }
          if (!tDone && bound < 0.002 * n) tDone = time.t;
          if (time.t >= tEnd || (aloft === 0 && flying.length === 0)) {
            tDone ||= time.t;
            emit({ t: time.t, base: true, rot: main.rot, cx: main.x, cy: main.y, ...airList() });
            ended = true;
          }
        }
      }
      return ended;
    },
    result() {
      const o = outcome();
      return {
        step: grid.steps(),
        t: time.t,
        tFall,
        tDone,
        surf: outline(),
        farS: 0,
        escFrac: o.esc,
        orbitFrac: o.orbit,
        /* 残った天体の質量は、あとから落ちた物も足す */
        left: main.m === 0 ? 0 : Math.max(0, 1 - o.esc - o.orbit),
        tPeak,
        total: Mt / gravity.M0,
        spin: main.w === 0 ? 0 : (2 * Math.PI) / main.w,
      };
    },
  };
}
