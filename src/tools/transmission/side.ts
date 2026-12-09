/** 変速機のページの図: 右から見た図（遠心クラッチと噛み合い） */

import { drawCut, SHOE_RP, shoePt, shoeSw } from './cut';
import {
  type Colors,
  cfLabel,
  drawHL,
  type Fit,
  fitBox,
  fmt,
  mpLabel,
  rotMark,
  type St,
  spun,
  style,
  subOf,
  TAU,
  text,
  type View,
} from './fig';
import { type Snap, SPEC } from './model';

/* ============ 右から見た図: 遠心クラッチと噛み合い ============ */
const P_E: [number, number] = [0, 0],
  P_M: [number, number] = [-58, 45],
  P_C: [number, number] = [-74, 92.4];
function gearPath(
  ctx: CanvasRenderingContext2D,
  X: (x: number) => number,
  Y: (y: number) => number,
  cx: number,
  cy: number,
  r: number,
  z: number,
  phi: number,
): void {
  const m = (2 * r) / z,
    ra = r + m,
    rr = r - 1.25 * m,
    pa = TAU / z;
  const shape: [number, number][] = [
    [rr, -0.5],
    [rr, -0.29],
    [ra, -0.15],
    [ra, 0.15],
    [rr, 0.29],
    [rr, 0.5],
  ];
  ctx.beginPath();
  for (let k = 0; k < z; k++) {
    const a = phi + k * pa;
    for (const [rad, u] of shape) {
      const t = a + u * pa,
        x = cx + rad * Math.cos(t),
        y = cy + rad * Math.sin(t);
      if (k === 0 && u === -0.5) ctx.moveTo(X(x), Y(y));
      else ctx.lineTo(X(x), Y(y));
    }
  }
  ctx.closePath();
}
function meshPhase(phi1: number, z1: number, z2: number, c1: [number, number], c2: [number, number]): number {
  const a = Math.atan2(c2[1] - c1[1], c2[0] - c1[0]);
  return -(z1 / z2) * (phi1 - a) + a + Math.PI + Math.PI / z2;
}
/** 歯車を残像つきで描く。速すぎるときは歯の帯をぼかした輪にする */
function gearBlur(
  c: Fit,
  C: Colors,
  cx: number,
  cy: number,
  r: number,
  z: number,
  phi: number,
  dphi: number,
  st: St,
  blur: boolean,
): void {
  const { ctx, X, Y, s } = c,
    y = style(C, st),
    m = (2 * r) / z;
  spun(
    ctx,
    phi,
    dphi,
    TAU / z,
    (ph) => {
      gearPath(ctx, X, Y, cx, cy, r, z, ph);
      ctx.fillStyle = y.f;
      ctx.strokeStyle = y.s;
      ctx.lineWidth = y.w;
      ctx.fill();
      ctx.stroke();
    },
    () => {
      ctx.fillStyle = y.f;
      ctx.strokeStyle = y.s;
      ctx.lineWidth = y.w;
      ctx.beginPath();
      ctx.arc(X(cx), Y(cy), s * (r - 1.25 * m), 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = s * 2.25 * m;
      ctx.beginPath();
      ctx.arc(X(cx), Y(cy), s * (r - 0.12 * m), 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
    blur,
  );
}
export function drawSide(cv: HTMLCanvasElement, f: Snap, prev: Snap | null, C: Colors, o: View = {}): void {
  const c = fitBox(cv, [-302, -74, 58, 192], 4),
    { ctx, X, Y, s, hR, hC } = c;
  const dA = (k: keyof Snap['ang']) => (prev ? f.ang[k] - prev.ang[k] : 0),
    PW = o.path !== false,
    pw = (st: St): St => (st === 'pow' && !PW ? 'spin' : st),
    blur = o.blur !== false;
  const eps = 0.25,
    cfOn = f.Tcf > eps,
    owOn = f.Tow < -0.05,
    mpOn = Math.abs(f.Tmp) > eps;
  const drumPow = cfOn || owOn || mpOn,
    spinD = f.drpm > 5,
    spinE = f.rpm > 5,
    cfl = cfLabel(f);
  /* チェーンと後ろのスプロケット（一部） */
  /* 後ろのスプロケットは実物（ピッチ円の半径 76.8 mm）より小さく描く */
  /* 前後とも歯の間隔 PCH で描く（実物より小さい）。チェーンの点は歯 2 枚に 1 つ */
  const PCH = 8.93,
    PR: [number, number] = [-212, 128],
    rS = (14 * PCH) / TAU,
    rR = (38 * PCH) / TAU,
    spSt = pw(f.crpm > 2 ? (f.gear > 0 && mpOn ? 'pow' : 'spin') : 'stop');
  const rwSt = f.v > 0.05 ? spSt : 'stop';
  gearBlur(c, C, PR[0], PR[1], rR, 38, f.ang.w, dA('w'), rwSt, blur);
  ctx.fillStyle = style(C, rwSt).f;
  ctx.strokeStyle = style(C, rwSt).s;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(X(PR[0]), Y(PR[1]), s * 10, 0, TAU);
  ctx.fill();
  ctx.stroke();
  hC('ドリブンスプロケット 38T', `後輪と一体・${subOf(rwSt, f.wrpm)}`, PR[0], PR[1], rR + 3);
  {
    /* 後輪の回転の印と回転数（ドリブンスプロケットの右下の空いた所） */
    const mx = X(PR[0] + rR * 0.95),
      my = Y(PR[1] + rR * 0.95);
    rotMark(ctx, C, mx, my, -f.ang.w, -dA('w'), blur); /* ドリブンスプロケットと同じ向きに回す */
    text(ctx, '後輪', mx + 16, my - 9, { size: 12, col: C.ink3, C });
    const num = fmt(f.wrpm);
    text(ctx, num, mx + 16, my + 8, { size: 15, w: 700, mono: true, C });
    ctx.font = `700 15px ${C.mono}`;
    text(ctx, 'rpm', mx + 16 + ctx.measureText(num).width + 4, my + 9, { size: 11, col: C.ink3, C, mono: true });
  }
  /* チェーン: 2 つのスプロケットの外側の接線 */
  const cdx = PR[0] - P_C[0],
    cdy = PR[1] - P_C[1],
    D = Math.hypot(cdx, cdy),
    base = Math.atan2(cdy, cdx),
    al = Math.acos((rS - rR) / D);
  const tg = (sg: number): [[number, number], [number, number]] => {
    const a = base + sg * al;
    return [
      [P_C[0] + rS * Math.cos(a), P_C[1] + rS * Math.sin(a)],
      [PR[0] + rR * Math.cos(a), PR[1] + rR * Math.sin(a)],
    ];
  };
  const top = tg(-1);
  /* 今のギアの組（N なら 1 速の組） */
  const g = f.gear || 1,
    pr = SPEC.pairs[g - 1],
    a = 50,
    rM = (a * pr.m) / (pr.m + pr.c),
    rC = (a * pr.c) / (pr.m + pr.c);
  const prSt = pw(f.gear > 0 && mpOn ? 'pow' : Math.abs(f.mrpm) > 5 || f.crpm > 2 ? 'spin' : 'stop');
  const phM = -f.ang.m,
    dM = -dA('m');
  gearBlur(c, C, P_M[0], P_M[1], rM, pr.m, phM, dM, prSt, blur);
  gearBlur(c, C, P_C[0], P_C[1], rC, pr.c, meshPhase(phM, pr.m, pr.c, P_M, P_C), (-dM * pr.m) / pr.c, prSt, blur);
  hC(`カウンターシャフトの ${g} 速ギア ${pr.c}T`, subOf(prSt, f.crpm), P_C[0], P_C[1], rC + 2, rS + 1);
  hC('ドライブスプロケット 14T', subOf(spSt, f.crpm), P_C[0], P_C[1], rS + 1);
  hC(`メインシャフトの ${g} 速ギア ${pr.m}T`, subOf(prSt, f.mrpm), P_M[0], P_M[1], rM + 2);
  /* ドライブスプロケット 14T（車体の左の端で歯車より奥）は輪郭だけ手前に描き、チェーンを巻く */
  const sy0 = style(C, spSt);
  spun(
    ctx,
    f.ang.c,
    dA('c'),
    TAU / 14,
    (ph) => {
      gearPath(ctx, X, Y, P_C[0], P_C[1], rS, 14, ph);
      ctx.strokeStyle = sy0.s;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    },
    () => {
      ctx.strokeStyle = sy0.s;
      ctx.lineWidth = s * 2.2;
      ctx.beginPath();
      ctx.arc(X(P_C[0]), Y(P_C[1]), s * rS, 0, TAU);
      ctx.stroke();
    },
    blur,
  );
  /* チェーンの輪: 上の直線 → 後ろのスプロケットの奥側 → 下の直線 → 前のスプロケットの奥側 */
  const loop: [number, number][] = [];
  const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number) => {
    const n = Math.max(6, Math.ceil(((a1 - a0) * r) / 3));
    for (let i = 0; i <= n; i++) {
      const u = a0 + ((a1 - a0) * i) / n;
      loop.push([cx + r * Math.cos(u), cy + r * Math.sin(u)]);
    }
  };
  arcPts(PR[0], PR[1], rR, base - al, base + al);
  arcPts(P_C[0], P_C[1], rS, base + al, base - al + TAU);
  loop.push(loop[0]);
  const cum = [0];
  for (let i = 1; i < loop.length; i++)
    cum.push(cum[i - 1] + Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1]));
  const total = cum[cum.length - 1];
  ctx.strokeStyle = spSt === 'pow' ? C.pow : C.ink3;
  ctx.lineWidth = s * 3.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [i, [x, y]] of loop.entries()) {
    if (i) ctx.lineTo(X(x), Y(y));
    else ctx.moveTo(X(x), Y(y));
  }
  ctx.stroke();
  hR(
    'チェーン',
    `${(f.v * 3.6).toFixed(1)} km/h`,
    top[1][0],
    Math.min(top[0][1], top[1][1]) - 4,
    top[0][0],
    Math.max(top[0][1], top[1][1]) + 4,
  );
  const at = (d: number): [number, number] => {
    let j = 1;
    while (j < cum.length - 1 && cum[j] < d) j++;
    const u = (d - cum[j - 1]) / Math.max(1e-9, cum[j] - cum[j - 1]);
    return [loop[j - 1][0] + (loop[j][0] - loop[j - 1][0]) * u, loop[j - 1][1] + (loop[j][1] - loop[j - 1][1]) * u];
  };
  const chain = (sh: number) => {
    ctx.fillStyle = C.surface;
    for (let d = ((sh % (2 * PCH)) + 2 * PCH) % (2 * PCH); d < total; d += 2 * PCH) {
      const [x, y] = at(d);
      ctx.beginPath();
      ctx.arc(X(x), Y(y), s * 1.1, 0, TAU);
      ctx.fill();
    }
  };
  spun(ctx, f.ang.c * rS, dA('c') * rS, 2 * PCH, chain, null, blur);
  /* クラッチアウター 65T（輪だけ）と 1 次減速 19T */
  const phD = f.ang.d,
    phCO = meshPhase(phD, 19, 65, P_E, P_M),
    coSt = pw(spinD ? (mpOn ? 'pow' : 'spin') : 'stop'),
    cy = style(C, coSt);
  const ring = (ph: number) => {
    gearPath(ctx, X, Y, P_M[0], P_M[1], 56.9, 65, ph);
    ctx.moveTo(X(P_M[0] + 46), Y(P_M[1]));
    ctx.arc(X(P_M[0]), Y(P_M[1]), s * 46, 0, TAU, true);
    ctx.fillStyle = cy.f;
    ctx.strokeStyle = cy.s;
    ctx.lineWidth = cy.w;
    ctx.fill('evenodd');
    ctx.stroke();
  };
  spun(
    ctx,
    phCO,
    (-dA('d') * 19) / 65,
    TAU / 65,
    ring,
    () => {
      ctx.strokeStyle = cy.s;
      ctx.fillStyle = cy.f;
      ctx.lineWidth = s * 11;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(X(P_M[0]), Y(P_M[1]), s * 52, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
    blur,
  );
  hC('クラッチアウター 65T', subOf(coSt, f.drpm / SPEC.p), P_M[0], P_M[1], 59, 45);
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = mpOn && PW ? C.pow : C.ink3;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(X(P_M[0]), Y(P_M[1]), s * 40, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  const pSt = pw(spinD ? (mpOn ? 'pow' : 'spin') : 'stop');
  gearBlur(c, C, P_E[0], P_E[1], 16.6, 19, phD, dA('d'), pSt, blur);
  /* 遠心クラッチ: ドラム・シュー 3 個・ばね・ワンウェイのローラー */
  const dSt = pw(spinD ? (drumPow ? 'pow' : 'spin') : 'stop'),
    dy = style(C, dSt);
  ctx.strokeStyle = dy.s;
  ctx.lineWidth = s * 2.6;
  ctx.beginPath();
  ctx.arc(X(0), Y(0), s * 48, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 1.4;
  spun(
    ctx,
    f.ang.d,
    dA('d'),
    TAU / 8,
    (ph) => {
      for (let k = 0; k < 8; k++) {
        const t = ph + (k * TAU) / 8;
        ctx.beginPath();
        ctx.moveTo(X(49.3 * Math.cos(t)), Y(49.3 * Math.sin(t)));
        ctx.lineTo(X(53 * Math.cos(t)), Y(53 * Math.sin(t)));
        ctx.stroke();
      }
    },
    () => {
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = s * 3.7;
      ctx.beginPath();
      ctx.arc(X(0), Y(0), s * 51.2, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
    blur,
  );
  hC('遠心クラッチのドラム', subOf(dSt, f.drpm), 0, 0, 54, 46.5);
  const shSt = pw(cfOn ? 'pow' : spinE ? 'spin' : 'stop'),
    sy = style(C, shSt),
    sw = shoeSw(f.rpm),
    rp = SHOE_RP;
  const shoes = (ph: number) => {
    for (let k = 0; k < 3; k++) {
      const t0 = ph + (k * TAU) / 3,
        pv = [rp * Math.cos(t0), rp * Math.sin(t0)];
      ctx.save();
      ctx.translate(X(pv[0]), Y(pv[1]));
      ctx.rotate(t0 - sw);
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const u = (i / 12) * 1.55,
          x = 46.3 * Math.cos(u) - rp,
          y = 46.3 * Math.sin(u);
        if (i) ctx.lineTo(s * x, s * y);
        else ctx.moveTo(s * x, s * y);
      }
      for (let i = 12; i >= 0; i--) {
        const u = (i / 12) * 1.55,
          x = 39 * Math.cos(u) - rp,
          y = 39 * Math.sin(u);
        ctx.lineTo(s * x, s * y);
      }
      ctx.closePath();
      ctx.fillStyle = sy.f;
      ctx.strokeStyle = sy.s;
      ctx.lineWidth = sy.w;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const u = (i / 12) * 1.55,
          x = 46.3 * Math.cos(u) - rp,
          y = 46.3 * Math.sin(u);
        if (i) ctx.lineTo(s * x, s * y);
        else ctx.moveTo(s * x, s * y);
      }
      ctx.strokeStyle = C.fric;
      ctx.lineWidth = s * 1.6;
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = C.ink2;
      ctx.beginPath();
      ctx.arc(X(pv[0]), Y(pv[1]), s * 2.2, 0, TAU);
      ctx.fill();
      /* ばねはシューの先端と、隣のシューの支点のピンを結ぶ */
      const q0 = shoePt(t0, sw, 41.5, 1.4),
        t2 = ph + ((k + 1) * TAU) / 3,
        q1 = [SHOE_RP * Math.cos(t2), SHOE_RP * Math.sin(t2)];
      ctx.strokeStyle = C.ink3;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i <= 10; i++) {
        const u = i / 10,
          x = q0[0] + (q1[0] - q0[0]) * u,
          y = q0[1] + (q1[1] - q0[1]) * u,
          n = i % 2 ? 1.8 : -1.8,
          nx = -(q1[1] - q0[1]),
          ny = q1[0] - q0[0],
          L = Math.hypot(nx, ny),
          e = i && i < 10;
        if (i) ctx.lineTo(X(x + (e ? (n * nx) / L : 0)), Y(y + (e ? (n * ny) / L : 0)));
        else ctx.moveTo(X(x), Y(y));
      }
      ctx.stroke();
      ctx.fillStyle = C.ink2;
      ctx.beginPath();
      ctx.arc(X(q0[0]), Y(q0[1]), s * 1.3, 0, TAU);
      ctx.fill();
    }
    /* 支点のピンはばねの端より手前に描く */
    ctx.fillStyle = C.ink2;
    for (let k = 0; k < 3; k++) {
      const t0 = ph + (k * TAU) / 3;
      ctx.beginPath();
      ctx.arc(X(rp * Math.cos(t0)), Y(rp * Math.sin(t0)), s * 2.2, 0, TAU);
      ctx.fill();
    }
  };
  spun(
    ctx,
    f.ang.e,
    dA('e'),
    TAU / 3,
    shoes,
    () => {
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = sy.s;
      ctx.lineWidth = s * 7.3;
      ctx.beginPath();
      ctx.arc(X(0), Y(0), s * (39 + 3.65 + sw * 30), 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = C.fric;
      ctx.lineWidth = s * 1.6;
      ctx.beginPath();
      ctx.arc(X(0), Y(0), s * (45.5 + sw * 9), 0, TAU);
      ctx.stroke();
    },
    blur,
  );
  hC('クラッチシュー（3 個）', `${cfl}・遠心力で外へ開く`, 0, 0, 46.5, 36);
  ctx.fillStyle = style(C, spinE ? 'spin' : 'stop').f;
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(X(0), Y(0), s * 10, 0, TAU);
  ctx.fill();
  ctx.stroke();
  const owSh = owOn && PW;
  spun(
    ctx,
    f.ang.e,
    dA('e'),
    TAU / 6,
    (ph) => {
      for (let k = 0; k < 6; k++) {
        const t = ph + (k * TAU) / 6;
        ctx.fillStyle = owSh ? C.pow : C.surface;
        ctx.strokeStyle = owSh ? C.pow : C.ink3;
        ctx.beginPath();
        ctx.arc(X(12.5 * Math.cos(t)), Y(12.5 * Math.sin(t)), s * 1.6, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
    },
    () => {
      ctx.strokeStyle = owSh ? C.pow : C.ink3;
      ctx.lineWidth = s * 3.2;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(X(0), Y(0), s * 12.5, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
    blur,
  );
  hC('ワンウェイクラッチ', owOn ? '伝達・ドラムがクランクを回す' : '空転', 0, 0, 15, 10);
  hC('クランク軸（エンジンの力の入口）', `${fmt(f.rpm)} rpm`, 0, 0, 10);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  spun(
    ctx,
    f.ang.e,
    dA('e'),
    TAU,
    (ph) => {
      ctx.beginPath();
      ctx.moveTo(X(0), Y(0));
      ctx.lineTo(X(8 * Math.cos(ph)), Y(8 * Math.sin(ph)));
      ctx.stroke();
    },
    null,
    blur,
  );
  hC('多板クラッチ', mpLabel(f), P_M[0], P_M[1], 43, 37);
  /* 遠心クラッチの拡大図（クランクと一緒に回るカメラ） */
  if (o.cut !== false) drawCut(c, f, prev, C, o);
  if (o.labels !== false) {
    text(ctx, '↓ エンジンの力', X(4), Y(-62), {
      size: 12,
      w: 700,
      align: 'right',
      col: PW && drumPow && f.Te > 0.3 ? C.pow : C.ink,
      C,
    });
    text(ctx, '遠心クラッチ', X(-48), Y(-48), { size: 12, col: C.ink2, align: 'right', C });
    text(ctx, f.gear ? `${f.gear} 速 ${pr.m}/${pr.c}` : f.wait ? '--' : 'N', X(P_C[0] + 40), Y(P_C[1] + 30), {
      size: 13,
      w: 700,
      col: prSt === 'pow' ? C.pow : C.ink2,
      C,
    });
    ctx.font = `700 13px ${C.sans}`;
    text(ctx, cfl, Math.min(X(36) + ctx.measureText(cfl).width / 2, c.W - 4), Y(54), {
      size: 13,
      w: 700,
      col: cfl !== '切断' ? C.pow : C.ink3,
      align: 'right',
      C,
    });
  }
  drawHL(cv, ctx, o.hl, C);
}
