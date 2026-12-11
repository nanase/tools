/**
 * 衝突の計算の格子: MLS-MPM の 1 ステップ（粒子から格子へ、格子、格子から粒子へ）と、状態方程式・強度、
 * 地表の線の測定
 */

import type { Air } from './sim-air';
import type { Body } from './sim-body';
import type { SimParams } from './types';

export function createGrid(p: SimParams, body: Body, air: Air) {
  const { D, g, v, R } = p,
    { T, Q, Rp, dx, nx, pad, NX, NY, Rw, x0, y0, n, px, py, vx, vy, C00, C01, C10, C11 } = body,
    { mass, V0, J, E, sxx, syy, sxy, szz, pOld, Poff, P0, K, dmg, vib, mat, state } = body,
    { cRef, Tg, sw, sb, surf, time } = body;

  /* 格子: 重力は中心を向き、天体の中では中心からの距離に比例する。波を吸収する層は天体の中だけ */
  const nodes = NX * NY,
    gm = new Float64Array(nodes),
    gu = new Float64Array(nodes),
    gv = new Float64Array(nodes),
    gGx = new Float32Array(nodes),
    gGy = new Float32Array(nodes),
    invdx = 1 / dx,
    Dinv = 4 * invdx * invdx,
    sponge = new Float32Array(nodes);
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const x = x0 + i * dx,
        yr = y0 + j * dx + R,
        r = Math.max(Math.hypot(x, yr), 1),
        gr = r < R ? (g * r) / R : (g * R * R) / (r * r),
        id = j * NX + i,
        dr = Math.max(i - (NX - pad - sw), pad + sw - i),
        db = pad + sb - j;
      gGx[id] = (-gr * x) / r;
      gGy[id] = (-gr * yr) / r;
      let s = 0;
      if (r < R + dx) {
        if (dr > 0) s = Math.max(s, dr / sw);
        if (db > 0) s = Math.max(s, db / sb);
      }
      sponge[id] = Math.min(1, s);
    }
  }

  const dampRate = (0.5 * cRef) / (sw * dx),
    /* 振動が減る時間。円柱の半径を球の半径に戻して使う */
    tau = (115 * Math.max(Rp * 2.8, dx)) / cRef,
    softT = 0.12 * Tg,
    hasStr = T.Y0 > 0 || T.mui > 0,
    cq1 = 0.6,
    cq2 = 1.5,
    cVib = p.cVib;

  let step = 0,
    cmax = Math.max(cRef, Math.sqrt(Q.A / Q.rho0)),
    vmax = v,
    therm = 1,
    cfl = 0.34,
    quietN = 0,
    vsm = 0;

  /** 地表の線: 列ごとに下から上へたどり、岩に入ったあと密度が 2 点続けて下がった所（飛んでいる塊は含めない） */
  function measure(): void {
    surf.fill(-1e9);
    const lim = 0.35 * T.rho0 * dx * dx;
    for (let i = 0; i < nx; i++) {
      /* 天体の円の外の列に地面はない（飛んでいる塊を地面と間違えない） */
      if (Math.abs(-Rw / 2 + (i + 0.5) * dx) > 0.97 * R) continue;
      const col = pad + i;
      let j = pad + 2;
      while (j < NY - pad - 1 && gm[j * NX + col] < lim) j++;
      for (; j < NY - pad - 1; j++) {
        if (gm[j * NX + col] < lim && gm[(j + 1) * NX + col] < lim) {
          const m0 = gm[(j - 1) * NX + col],
            m1 = gm[j * NX + col];
          surf[i] = y0 + (j - 1) * dx + (dx * (m0 - lim)) / Math.max(m0 - m1, 1e-9);
          break;
        }
      }
    }
  }

  /** 格子の 1 ステップ */
  function oneStep(): void {
    const dt = (cfl * dx) / (cmax + vmax);
    gm.fill(0);
    gu.fill(0);
    gv.fill(0);
    if (therm && time.t >= softT) {
      /* 衝撃波が抜けたので熱の圧力を切る。切り替えの瞬間の圧力は差分で残す */
      therm = 0;
      cfl = 0.42;
      for (let q = 0; q < n; q++) {
        if (mat[q]) K[q] = T.A;
        if (state[q] !== 0) continue;
        const eta0 = 1 / J[q];
        Poff[q] = eta0 < 0.8 ? 0 : pOld[q] - K[q] * (eta0 - 1);
      }
    }
    air.move(dt);
    vsm = 0;
    /* 粒子から格子へ */
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0) continue;
      const m = mat[q] && therm ? Q : T,
        x = px[q],
        y = py[q],
        Jq = J[q],
        eta = 1 / Jq,
        mu = eta - 1,
        rho = m.rho0 * eta,
        Vq = V0[q] * Jq,
        e = E[q],
        w = e / (m.E0 * eta * eta) + 1,
        Kq = K[q],
        Bq = (Kq * m.B) / m.A;
      let Pr: number;
      if (therm) {
        if (eta >= 1 || e <= m.Eiv) {
          Pr = (m.a + m.b / w) * rho * e + Kq * mu + (eta >= 1 ? Bq * mu * mu : 0);
        } else {
          const z = 1 / eta - 1,
            P2 = m.a * rho * e + ((m.b * rho * e) / w + Kq * mu * Math.exp(-m.beta * z)) * Math.exp(-m.alpha * z * z);
          if (e >= m.Ecv) Pr = P2;
          else {
            const P1 = (m.a + m.b / w) * rho * e + Kq * mu,
              f = (e - m.Eiv) / (m.Ecv - m.Eiv);
            Pr = P1 * (1 - f) + P2 * f;
          }
        }
        Pr += P0[q];
      } else {
        Pr = eta < 0.8 ? 0 : Kq * mu + Poff[q];
      }
      const divL = C00[q] + C11[q];
      let qv = 0;
      if (divL < 0) {
        const c2 = Math.max((Kq + 2 * Bq * Math.max(mu, 0)) / m.rho0 + therm * (m.a + m.b + 1) * Math.max(e, 0), 1);
        qv = rho * (cq2 * dx * dx * divL * divL - cq1 * Math.sqrt(c2) * dx * divL);
      }
      const lim = m.Pmin * (1 - dmg[q]);
      if (Pr < -lim) {
        Pr = -lim;
        if (m.Pmin > 0) dmg[q] = 1;
      }
      if (eta < 0.8 && Pr < 0) Pr = 0;
      pOld[q] = Pr;
      const Pt = Pr + qv,
        sa = sxx[q] - Pt,
        sb2 = syy[q] - Pt,
        sc = sxy[q];
      if (therm)
        E[q] = Math.max(
          e + (dt * (-Pt * divL + sxx[q] * C00[q] + syy[q] * C11[q] + sxy[q] * (C01[q] + C10[q]))) / rho,
          0,
        );
      const fx = (x - x0) * invdx,
        fy = (y - y0) * invdx,
        bi = Math.floor(fx - 0.5),
        bj = Math.floor(fy - 0.5);
      if (bi < 0 || bj < 0 || bi + 2 >= NX || bj + 2 >= NY - 1) {
        /* 地面より上なら飛び続ける */
        if (Math.hypot(x, y + R) > R) air.toBall(q);
        else state[q] = 1;
        continue;
      }
      if ((bi < pad + 3 || bi + 2 >= NX - pad - 3) && Math.hypot(x, y + R) > R + 2 * dx) {
        air.toBall(q);
        continue;
      }
      const ax = fx - bi,
        ay = fy - bj,
        w0 = 0.5 * (1.5 - ax) * (1.5 - ax),
        w1 = 0.75 - (ax - 1) * (ax - 1),
        w2 = 0.5 * (ax - 0.5) * (ax - 0.5),
        u0 = 0.5 * (1.5 - ay) * (1.5 - ay),
        u1 = 0.75 - (ay - 1) * (ay - 1),
        u2 = 0.5 * (ay - 0.5) * (ay - 0.5),
        mp = mass[q],
        k = dt * Vq * Dinv,
        A00 = mp * C00[q] - k * sa,
        A01 = mp * C01[q] - k * sc,
        A10 = mp * C10[q] - k * sc,
        A11 = mp * C11[q] - k * sb2,
        mvx = mp * vx[q],
        mvy = mp * vy[q];
      for (let b = 0; b < 3; b++) {
        const wy = b === 0 ? u0 : b === 1 ? u1 : u2,
          dy = (b - ay) * dx,
          row = (bj + b) * NX + bi;
        for (let a = 0; a < 3; a++) {
          const ww = (a === 0 ? w0 : a === 1 ? w1 : w2) * wy,
            dxx = (a - ax) * dx,
            id = row + a;
          gm[id] += ww * mp;
          gu[id] += ww * (mvx + A00 * dxx + A01 * dy);
          gv[id] += ww * (mvy + A10 * dxx + A11 * dy);
        }
      }
    }
    /* 格子 */
    for (let j = 0; j < NY; j++) {
      const row = j * NX;
      for (let i = 0; i < NX; i++) {
        const id = row + i,
          mg = gm[id];
        if (mg <= 0) continue;
        let u = gu[id] / mg + dt * gGx[id],
          w = gv[id] / mg + dt * gGy[id];
        if (i <= pad || i >= NX - pad) u = 0;
        if (j <= pad) {
          u = 0;
          w = 0;
        }
        const s = sponge[id];
        if (s > 0) {
          const f = 1 / (1 + dt * dampRate * s * s * s * 4);
          u *= f;
          w *= f;
        }
        gu[id] = u;
        gv[id] = w;
      }
    }
    /* 格子から粒子へ。粒子の状態を更新する */
    let cm = 1,
      vm = 1;
    for (let q = 0; q < n; q++) {
      if (state[q] !== 0) continue;
      const x = px[q],
        y = py[q],
        fx = (x - x0) * invdx,
        fy = (y - y0) * invdx,
        bi = Math.floor(fx - 0.5),
        bj = Math.floor(fy - 0.5),
        ax = fx - bi,
        ay = fy - bj,
        w0 = 0.5 * (1.5 - ax) * (1.5 - ax),
        w1 = 0.75 - (ax - 1) * (ax - 1),
        w2 = 0.5 * (ax - 0.5) * (ax - 0.5),
        u0 = 0.5 * (1.5 - ay) * (1.5 - ay),
        u1 = 0.75 - (ay - 1) * (ay - 1),
        u2 = 0.5 * (ay - 0.5) * (ay - 0.5);
      let nu = 0,
        nv = 0,
        c00 = 0,
        c01 = 0,
        c10 = 0,
        c11 = 0;
      for (let b = 0; b < 3; b++) {
        const wy = b === 0 ? u0 : b === 1 ? u1 : u2,
          dy = (b - ay) * dx,
          row = (bj + b) * NX + bi;
        for (let a = 0; a < 3; a++) {
          const ww = (a === 0 ? w0 : a === 1 ? w1 : w2) * wy,
            dxx = (a - ax) * dx,
            id = row + a,
            u = gu[id],
            w = gv[id];
          nu += ww * u;
          nv += ww * w;
          c00 += ww * u * dxx;
          c01 += ww * u * dy;
          c10 += ww * w * dxx;
          c11 += ww * w * dy;
        }
      }
      c00 *= Dinv;
      c01 *= Dinv;
      c10 *= Dinv;
      c11 *= Dinv;
      vx[q] = nu;
      vy[q] = nv;
      C00[q] = c00;
      C01[q] = c01;
      C10[q] = c10;
      C11[q] = c11;
      px[q] = x + dt * nu;
      py[q] = y + dt * nv;
      const div = c00 + c11;
      let Jn = J[q] * (1 + dt * div);
      Jn = Jn < 0.1 ? 0.1 : Jn > 20 ? 20 : Jn;
      J[q] = Jn;
      const m = mat[q] && therm ? Q : T;
      if (Jn > 3 && E[q] > m.Ecv) {
        state[q] = 4;
        continue;
      }
      const sp2 = nu * nu + nv * nv;
      if (sp2 > vm) vm = sp2;
      if (Jn < 1.4 && sp2 > vsm && Math.hypot(x, y + R) < R - dx) vsm = sp2;
      const eta = 1 / Jn,
        mu = eta - 1,
        e = E[q],
        Kq = K[q],
        c2 = therm
          ? eta < 0.7
            ? ((m.a + m.b + 1) * e) / (1 + e / m.E0) + 1e4
            : (Kq + (2 * Kq * m.B * Math.max(mu, 0)) / m.A) / m.rho0 + ((m.a + m.b + 1) * e) / (1 + e / m.E0)
          : (Kq / T.rho0) * 1.15;
      if (c2 > cm) cm = c2;
      if (hasStr || mat[q]) {
        const S = mat[q] && therm ? Q : T,
          G = 0.6 * Kq * Math.max(eta, 0.2),
          trD = div / 3,
          wr = 0.5 * (c01 - c10),
          a0 = sxx[q],
          b0 = syy[q],
          c0 = sxy[q],
          s00 = a0 + dt * (2 * G * (c00 - trD) + 2 * wr * c0),
          s11 = b0 + dt * (2 * G * (c11 - trD) - 2 * wr * c0),
          s01 = c0 + dt * (G * (c01 + c10) + wr * (b0 - a0)),
          s22 = szz[q] + dt * (2 * G * -trD),
          J2 = 0.5 * (s00 * s00 + s11 * s11 + s22 * s22) + s01 * s01,
          Pp = pOld[q];
        let Pe = Pp;
        if (cVib > 0) {
          /* 振動は衝撃波が通るときだけ与え、あとは減るだけ */
          let vv = vib[q];
          if (therm) {
            const cand = cVib * Math.sqrt(sp2);
            if (cand > vv) vv = cand;
          }
          vv *= Math.exp(-dt / tau);
          vib[q] = vv;
          Pe = Pp - S.rho0 * cRef * vv;
        }
        if (Pe < 0) Pe = 0;
        const Yi = S.Y0 + (S.mui * Pe) / (1 + (S.mui * Pe) / Math.max(S.Ylim - S.Y0, 1)),
          Yd = Math.min(S.Yd0 + S.mud * Pe, Yi),
          Dm = dmg[q],
          Tk = 293 + e / S.cv,
          Tm = S.Tm * Math.cbrt(Math.max(Pp, 0) / 6e9 + 1);
        let Y = (1 - Dm) * Yi + Dm * Yd;
        Y = Tk >= Tm ? 0 : Y * Math.tanh(1.2 * (Tm / Tk - 1));
        if (eta < 0.85) Y = 0;
        const sJ = Math.sqrt(J2);
        if (sJ > Y) {
          const f = sJ > 0 ? Y / sJ : 0;
          sxx[q] = s00 * f;
          syy[q] = s11 * f;
          sxy[q] = s01 * f;
          szz[q] = s22 * f;
          dmg[q] = Math.min(1, Dm + (sJ - Y) / (2 * G) / Math.SQRT1_2 / (0.04 * (1 + Math.max(Pp, 0) / 3e8)));
        } else {
          sxx[q] = s00;
          syy[q] = s11;
          sxy[q] = s01;
          szz[q] = s22;
        }
      }
    }
    cmax = Math.sqrt(cm);
    vmax = Math.sqrt(vm);
    if (time.t > 0.9 * Tg && Math.sqrt(vsm) < 0.025 * Math.sqrt(g * D)) quietN++;
    else quietN = 0;
    time.t += dt;
    step++;
  }

  return {
    advance: oneStep,
    measure,
    /** 進んだステップの数 */
    steps: () => step,
    vmax: () => vmax,
    /** 岩の動きが止まっているステップが続いた数 */
    quiet: () => quietN,
  };
}
