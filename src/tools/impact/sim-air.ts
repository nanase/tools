/**
 * 衝突の計算の、空を飛ぶ物: 格子を離れた粒子と細かい噴出物を、天体の重力と大気の抵抗で追い、地面に積む。
 * 細かい噴出物の放出の位置・速度・時刻もここで決める
 */

import { ejectaSpeed } from './model';
import type { Body } from './sim-body';
import type { SimParams } from './types';

export type Air = ReturnType<typeof createAir>;

export function createAir(p: SimParams, body: Body) {
  const { D, g, v, R } = p,
    { T, dx, nx, Rw, y0, NY, est, n, px, py, vx, vy, C00, C01, C10, C11, V0, state, band } = body,
    { rnd, th, cth, Tg, surf, top, topFar, speedHeat, heatOf, time } = body,
    /* 飛んでいる粒子の座標（天体の中心から） */
    bx = new Float64Array(est),
    by = new Float64Array(est),
    bvx = new Float64Array(est),
    bvy = new Float64Array(est),
    ballHeat = new Uint8Array(est),
    GM = g * R * R,
    atmH = p.atmH,
    airRho = p.airRho,
    yTop = y0 + (NY - 5) * dx,
    /* 飛ぶ物の大きさ（大気の抵抗に効く） */
    ejS = Math.max(D / 300, 0.5);

  /* 細かい噴出物: 放出の位置を体積 ∝ x³ から選び、速度と放出の時刻を式で決める */
  const NF = p.ej.n,
    Fs = new Float64Array(NF),
    Fvt = new Float64Array(NF),
    Fvr = new Float64Array(NF),
    Ft = new Float64Array(NF),
    fragPar = new Int32Array(NF),
    Fh = new Uint8Array(NF),
    cxx = new Float64Array(NF),
    cyy = new Float64Array(NF),
    cvx = new Float64Array(NF),
    cvy = new Float64Array(NF),
    cst = new Uint8Array(NF),
    active: number[] = [],
    fragDist: number[] = [];
  {
    const { law, a: a0, Rc } = p.ej,
      U = v * Math.sin(th),
      xEnd = Math.min(law.n2 * Rc * 0.97, 0.8 * Math.PI * R),
      xBeg = Math.min(1.2 * a0, xEnd * 0.5),
      pUp = 0.5 * Math.min(1, (p.thetaDeg / 30) ** 1.2) * (1 - 0.3 * cth),
      /* x までに要する時間の表（dx/dt = v(x) を積分し、掘削の時間に合わせる） */
      NT = 200,
      tTab = new Float64Array(NT + 1);
    for (let i = 0; i < NT; i++) {
      const xa = xBeg + ((i + 0.5) / NT) * (xEnd - xBeg);
      tTab[i + 1] = tTab[i] + (xEnd - xBeg) / NT / Math.max(ejectaSpeed(law, xa, Rc, g), 1);
    }
    const tScale = (0.6 * Tg) / tTab[NT],
      list: { s: number; vt: number; vr: number; t: number; q: number; hot: number }[] = [];
    for (let k = 0; k < NF; k++) {
      const x = Math.cbrt(xBeg ** 3 + rnd() * (xEnd ** 3 - xBeg ** 3)),
        vv = Math.min(0.6 * U, ejectaSpeed(law, x, Rc, g)),
        side = rnd() < pUp ? -1 : 1,
        speed = vv * (1 + side * 0.35 * cth) * (0.85 + rnd() * 0.3),
        ang = (45 - side * 12 * cth + (rnd() - 0.5) * 16) * (Math.PI / 180),
        /* 放出の速さに応じた衝撃の熱を持つ */
        Tgain = (1.5 * speed * speed) / 2 / T.cv,
        ti = Math.min(NT, Math.max(0, Math.round(((x - xBeg) / (xEnd - xBeg)) * NT)));
      list.push({
        s: side * x + 0.05 * D * cth,
        vt: side * speed * Math.cos(ang),
        vr: speed * Math.sin(ang),
        t: tTab[ti] * tScale,
        /* 色は放出の位置に応じた深さの粒子から借りる（衝突体の粒子は避ける） */
        q: Math.floor(rnd() * n),
        hot: Math.min(255, (Math.min(Tgain, 3500) / 4000) * 255),
      });
    }
    list.sort((a, b) => a.t - b.t);
    list.forEach((e, k) => {
      Fs[k] = e.s;
      Fvt[k] = e.vt;
      Fvr[k] = e.vr;
      Ft[k] = e.t;
      /* 浅い粒子を探す */
      let q = e.q;
      for (let tries = 0; tries < 40 && (band[q] === 8 || py[q] < -Math.max(0.12 * Math.abs(e.s), 2 * dx)); tries++)
        q = Math.floor(rnd() * n);
      fragPar[k] = q;
      Fh[k] = e.hot;
    });
  }

  let airCount = 0,
    /* 戻ってくる物だけの数 */
    airBound = 0,
    peakAir = 0,
    launched = 0,
    fragEsc = 0,
    fragLeft = 0,
    pend: number[] = [];

  function toBall(q: number): void {
    ballHeat[q] = Math.max(heatOf(q), speedHeat(vx[q] * vx[q] + vy[q] * vy[q]));
    bx[q] = px[q];
    by[q] = py[q] + R;
    bvx[q] = vx[q];
    bvy[q] = vy[q];
    state[q] = 2;
  }
  /** 中心からの座標 (X, Y) の真下の地面の高さと、列の番号（計算の範囲の外は −1） */
  function column(X: number, Y: number): number {
    if (Y <= 0 || Math.abs(X) >= Rw / 2) return -1;
    const i = Math.floor((X + Rw / 2) / dx),
      h = (time.phase === 0 ? surf : top)[i];
    return h > -1e8 ? i : -1;
  }
  /** 中心からの座標 (X, Y) が地面より下か */
  function below(X: number, Y: number, r: number): boolean {
    const i = column(X, Y);
    if (i >= 0) return Y - R <= (time.phase === 0 ? surf : top)[i];
    const a = Math.abs(R * Math.atan2(X, Y));
    if (a < Rw / 2) return r <= R;
    return r - R <= topFar[(X > 0 ? 400 : 0) + Math.min(399, Math.floor(Math.log(a / (Rw / 2)) / 0.05))];
  }
  /** 地面に積む。積もった位置を返す */
  function pile(X: number, Y: number, area: number): [number, number] {
    const i = column(X, Y);
    if (i >= 0) {
      const dh = area / dx,
        h = (time.phase === 0 ? surf : top)[i];
      if (time.phase === 1) {
        top[i] += dh * 0.5;
        if (i > 0) top[i - 1] += dh * 0.25;
        if (i < nx - 1) top[i + 1] += dh * 0.25;
      }
      return [X, h];
    }
    const sv = R * Math.atan2(X, Y),
      a = Math.abs(sv);
    let h = 0;
    if (a >= Rw / 2) {
      const k = (sv > 0 ? 400 : 0) + Math.min(399, Math.floor(Math.log(a / (Rw / 2)) / 0.05));
      h = topFar[k];
      topFar[k] += area / (0.05 * a);
    }
    const b = sv / R,
      r = R + h;
    return [r * Math.sin(b), r * Math.cos(b) - R];
  }
  /** 飛んでいる物を、中心力と大気の抵抗で進める */
  function moveBalls(dt: number): void {
    airCount = 0;
    airBound = 0;
    for (let q = 0; q < n; q++) {
      const st = state[q];
      if (st === 4) {
        const r0 = Math.hypot(px[q], py[q] + R),
          ag = -GM / (r0 * r0 * r0);
        vx[q] += ag * px[q] * dt;
        vy[q] += ag * (py[q] + R) * dt;
        px[q] += vx[q] * dt;
        py[q] += vy[q] * dt;
        if (Math.hypot(px[q], py[q]) > D * 4 || Math.hypot(px[q], py[q] + R) < R) state[q] = 1;
        continue;
      }
      if (st !== 2) continue;
      const x = bx[q],
        y = by[q],
        r2 = x * x + y * y,
        r = Math.sqrt(r2),
        ag = -GM / (r2 * r),
        h = r - R;
      let ux = bvx[q] + ag * x * dt,
        uy = bvy[q] + ag * y * dt;
      if (airRho > 0 && h < atmH * 20) {
        const f = 1 / (1 + ((0.75 * airRho * Math.exp(-h / atmH) * Math.hypot(ux, uy)) / (2700 * ejS)) * dt);
        ux *= f;
        uy *= f;
      }
      bvx[q] = ux;
      bvy[q] = uy;
      const nx2 = x + ux * dt,
        ny2 = y + uy * dt,
        r3 = Math.hypot(nx2, ny2);
      bx[q] = nx2;
      by[q] = ny2;
      if (r3 > 200 * R) {
        state[q] = 1;
        continue;
      }
      if (time.phase === 0 && Math.abs(nx2) < Rw / 2 - 6 * dx && ny2 - R < yTop - 2 * dx && ny2 - R > y0 + 2 * dx) {
        /* 格子へ戻す */
        px[q] = nx2;
        py[q] = ny2 - R;
        vx[q] = ux;
        vy[q] = uy;
        C00[q] = C01[q] = C10[q] = C11[q] = 0;
        state[q] = 0;
        continue;
      }
      if (below(nx2, ny2, r3)) {
        const [lx, ly] = pile(nx2, ny2, V0[q] * 1.25);
        pend.push(q, lx, ly, ballHeat[q]);
        state[q] = 5;
        continue;
      }
      airCount++;
      if ((ux * ux + uy * uy) / 2 - GM / r3 < 0) airBound++;
    }
    while (launched < NF && Ft[launched] <= time.t) {
      const k = launched++,
        sv = Fs[k],
        a = sv / R,
        c = Math.cos(a),
        sn = Math.sin(a),
        X = R * sn,
        Y = R * c,
        i = column(X, Y),
        r = i >= 0 ? Math.hypot(X, (time.phase === 0 ? surf : top)[i] + R) + 0.2 * dx : R + 0.2 * dx;
      cxx[k] = r * sn;
      cyy[k] = r * c;
      cvx[k] = Fvt[k] * c + Fvr[k] * sn;
      cvy[k] = -Fvt[k] * sn + Fvr[k] * c;
      cst[k] = 1;
      active.push(k);
    }
    let bound = 0;
    for (let a = active.length - 1; a >= 0; a--) {
      const id = active[a],
        x = cxx[id],
        y = cyy[id],
        r2 = x * x + y * y,
        r = Math.sqrt(r2),
        ag = -GM / (r2 * r),
        h = r - R;
      let ux = cvx[id] + ag * x * dt,
        uy = cvy[id] + ag * y * dt;
      if (airRho > 0 && h < atmH * 20) {
        const f = 1 / (1 + ((0.75 * airRho * Math.exp(-h / atmH) * Math.hypot(ux, uy)) / (2700 * ejS)) * dt);
        ux *= f;
        uy *= f;
      }
      cvx[id] = ux;
      cvy[id] = uy;
      const nx2 = x + ux * dt,
        ny2 = y + uy * dt,
        r3 = Math.hypot(nx2, ny2);
      cxx[id] = nx2;
      cyy[id] = ny2;
      if (r3 > 200 * R) {
        cst[id] = 0;
        fragEsc++;
      } else if (below(nx2, ny2, r3)) {
        cst[id] = 2;
        const sv = Math.abs(R * Math.atan2(nx2, ny2));
        fragDist.push(sv);
        const b = (R * Math.atan2(nx2, ny2)) / R,
          i = column(nx2, ny2);
        if (i >= 0) pend.push(n + id, nx2, (time.phase === 0 ? surf : top)[i], Fh[id]);
        else pend.push(n + id, R * Math.sin(b), R * Math.cos(b) - R, Fh[id]);
      } else if ((ux * ux + uy * uy) / 2 - GM / r3 < 0) bound++;
      if (cst[id] !== 1) {
        active[a] = active[active.length - 1];
        active.pop();
      }
    }
    airCount += active.length;
    airBound += bound;
    if (airCount > peakAir) peakAir = airCount;
  }
  function airList(): { air: Float32Array; land: Float32Array } {
    let m = active.length;
    for (let q = 0; q < n; q++) if (state[q] === 2 || state[q] === 4) m++;
    const a = new Float32Array(m * 5);
    let k = 0;
    for (let q = 0; q < n; q++) {
      const st = state[q];
      if (st !== 2 && st !== 4) continue;
      a[k++] = q;
      a[k++] = st === 2 ? bx[q] : px[q];
      a[k++] = st === 2 ? by[q] - R : py[q];
      a[k++] = st === 2 ? 1 : 2;
      a[k++] = st === 2 ? ballHeat[q] : heatOf(q);
    }
    for (let i = 0; i < launched; i++) {
      if (cst[i] !== 1) continue;
      a[k++] = n + i;
      a[k++] = cxx[i];
      a[k++] = cyy[i] - R;
      a[k++] = 1;
      a[k++] = Fh[i];
    }
    const out = { air: a, land: Float32Array.from(pend) };
    pend = [];
    return out;
  }

  return {
    fragPar,
    toBall,
    move: moveBalls,
    list: airList,
    /** 全部を放出し、戻ってくる物がほぼ落ちた */
    fallen: () => launched >= NF && airBound <= peakAir * 0.01,
    /** 全部を放出し、空に何もない */
    cleared: () => launched >= NF && airCount === 0,
    /** 計算の終わりに、空に残る細かい噴出物を飛び去る物と軌道に残る物に分ける */
    settle(): void {
      for (const id of active) {
        const r = Math.hypot(cxx[id], cyy[id]);
        if ((cvx[id] ** 2 + cvy[id] ** 2) / 2 - GM / r > 0) fragEsc++;
        else fragLeft++;
      }
    },
    /** 細かい噴出物の落ちた距離と、飛び去った割合・軌道に残った割合 */
    stats() {
      const far = fragDist.sort((a, b) => a - b)[Math.floor(fragDist.length * 0.99)] ?? 0;
      return { farS: far, escFrac: fragEsc / NF, orbitFrac: fragLeft / NF };
    },
  };
}
