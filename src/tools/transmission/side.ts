/** 変速機のページの図: 右から見た図（遠心クラッチと噛み合い）。部品を厚みのある板として重ねる */

import { nowS } from '@lib/num/clock';
import { drawCut, shoeSw, shoes3, shoesP } from './cut';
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
  subOf,
  TAU,
  text,
  type View,
} from './fig';
import { type Snap, SPEC } from './model';
import { circle, edge, lit, mats, motion, polyP, type Rgb, ringP, sheen, slab } from './solid';

type G = CanvasRenderingContext2D;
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
interface Wheel {
  cx: number;
  cy: number;
  r: number;
  z: number;
  phi: number;
  dphi: number;
  col: Rgb;
  /** 厚み [px]・輪の内の半径・ハブの半径・穴の数。ring は中を抜いた輪だけ */
  d: number;
  rim: number;
  hub: number;
  holes: number;
  ring?: number;
}
function wheel(c: Fit, w: Wheel, now: number, bl: boolean): void {
  const { ctx, X, Y, s } = c,
    x = X(w.cx),
    y = Y(w.cy),
    m = (2 * w.r) / w.z,
    rr = (w.r - 1.25 * m) * s,
    face = sheen(ctx, x, y, w.r * s, w.col),
    dark = edge(w.col);
  const inner = w.ring ? w.ring * s : 0;
  slab(ctx, () => circle(ctx, x, y, rr, inner), w.d, dark, face, 'evenodd');
  motion(
    ctx,
    w.phi,
    w.dphi,
    TAU / w.z,
    now,
    bl,
    (ph) =>
      slab(
        ctx,
        () => {
          gearPath(ctx, X, Y, w.cx, w.cy, w.r, w.z, ph);
          if (inner) {
            ctx.moveTo(x + inner, y);
            ctx.arc(x, y, inner, 0, TAU, true);
          }
        },
        w.d,
        dark,
        face,
        'evenodd',
      ),
    () => {
      ctx.globalAlpha = 0.55;
      slab(ctx, () => circle(ctx, x, y, (w.r + m * 0.9) * s, rr - 1), w.d, dark, lit(w.col, 0.72), 'evenodd');
      ctx.globalAlpha = 1;
    },
  );
  circle(ctx, x, y, rr, inner);
  ctx.fillStyle = face;
  ctx.fill('evenodd');
  if (!w.ring && w.rim > w.hub + 2) {
    circle(ctx, x, y, w.rim * s);
    ctx.fillStyle = edge(w.col);
    ctx.fill();
    ctx.save();
    ctx.clip();
    circle(ctx, x + 1, y + 1.8, w.rim * s);
    ctx.fillStyle = lit(w.col, 0.68);
    ctx.fill();
    if (w.holes) {
      const rm = ((w.rim + w.hub) / 2) * s,
        rh = Math.min((w.rim - w.hub) * 0.32 * s, rm * Math.sin(Math.PI / w.holes) * 0.7);
      motion(
        ctx,
        w.phi,
        w.dphi,
        TAU / w.holes,
        now,
        bl,
        (ph) => {
          ctx.beginPath();
          for (let k = 0; k < w.holes; k++) {
            const a = ph + (k * TAU) / w.holes;
            ctx.moveTo(x + rm * Math.cos(a) + rh, y + rm * Math.sin(a));
            ctx.arc(x + rm * Math.cos(a), y + rm * Math.sin(a), rh, 0, TAU);
          }
          ctx.fillStyle = lit(w.col, 0.34);
          ctx.fill();
        },
        () => {
          ctx.globalAlpha = 0.4;
          circle(ctx, x, y, rm + rh, rm - rh);
          ctx.fillStyle = edge(w.col);
          ctx.fill('evenodd');
          ctx.globalAlpha = 1;
        },
      );
    }
    ctx.restore();
    slab(ctx, () => circle(ctx, x, y, w.hub * s), w.d * 0.5, dark, lit(w.col, 0.92));
  }
}
/** 部品の下に落ちる影 */
const shade = (ctx: G, x: number, y: number, r1: number, r0 = 0, a = 0.26) => {
  circle(ctx, x, y, r1, r0);

  ctx.fillStyle = `rgb(0 0 0 / ${a})`;
  ctx.fill('evenodd');
};
export function drawSide(cv: HTMLCanvasElement, f: Snap, prev: Snap | null, C: Colors, o: View = {}): void {
  const c = fitBox(cv, [-302, -74, 58, 192]),
    { ctx, X, Y, s, hit } = c,
    M = mats(C),
    now = nowS(),
    bl = o.blur !== false,
    PW = o.path !== false,
    pw = (st: St): St => (st === 'pow' && !PW ? 'spin' : st),
    dA = (k: keyof Snap['ang']) => (prev ? f.ang[k] - prev.ang[k] : 0);
  /** 部品の名前は、描いた順に、描いた形で登録する（後のものが手前） */
  const ring = (name: string, sub: string, [x, y]: readonly number[], r: number, r0 = 0) =>
    hit(name, sub, ringP(X(x), Y(y), r * s, r0 * s));
  const eps = 0.25,
    cfOn = Math.abs(f.Tcf) > eps,
    owOn = f.Tow < -0.05,
    mpOn = Math.abs(f.Tmp) > eps,
    drumPow = cfOn || owOn || mpOn,
    spinD = f.drpm > 5,
    spinE = f.rpm > 5,
    cfl = cfLabel(f),
    th = Math.max(2, s * 4);
  const PCH = 8.93,
    PR: [number, number] = [-212, 128],
    rS = (14 * PCH) / TAU,
    rR = (38 * PCH) / TAU,
    spSt = pw(f.crpm > 2 ? (f.gear > 0 && mpOn ? 'pow' : 'spin') : 'stop'),
    rwSt = f.v > 0.05 ? spSt : 'stop';
  wheel(
    c,
    {
      cx: PR[0],
      cy: PR[1],
      r: rR,
      z: 38,
      phi: f.ang.w,
      dphi: dA('w'),
      col: M[rwSt],
      d: th,
      rim: 44,
      hub: 12,
      holes: 6,
    },
    now,
    bl,
  );
  slab(ctx, () => circle(ctx, X(PR[0]), Y(PR[1]), s * 5), 1.5, edge(M.spin), lit(M[rwSt], 0.6));
  ring('ドリブンスプロケット 38T', `後輪と一体・${subOf(rwSt, f.wrpm)}`, PR, rR + 3);
  /* ドライブスプロケット 14T（いちばん奥） */
  wheel(
    c,
    {
      cx: P_C[0],
      cy: P_C[1],
      r: rS,
      z: 14,
      phi: f.ang.c,
      dphi: dA('c'),
      col: M[spSt],
      d: th,
      rim: 12,
      hub: 6,
      holes: 0,
    },
    now,
    bl,
  );
  ring('ドライブスプロケット 14T', subOf(spSt, f.crpm), P_C, rS + 2.5);
  /* チェーン: 外の板と内の板を交互に置く */
  const cdx = PR[0] - P_C[0],
    cdy = PR[1] - P_C[1],
    base = Math.atan2(cdy, cdx),
    al = Math.acos((rS - rR) / Math.hypot(cdx, cdy));
  const loop: [number, number][] = [],
    arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
      const n = Math.max(6, Math.ceil(((a1 - a0) * r) / 3));
      for (let i = 0; i <= n; i++)
        loop.push([cx + r * Math.cos(a0 + ((a1 - a0) * i) / n), cy + r * Math.sin(a0 + ((a1 - a0) * i) / n)]);
    };
  arc(PR[0], PR[1], rR, base - al, base + al);
  arc(P_C[0], P_C[1], rS, base + al, base - al + TAU);
  loop.push(loop[0]);
  const cum = [0];
  for (let i = 1; i < loop.length; i++)
    cum.push(cum[i - 1] + Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1]));
  const total = cum[cum.length - 1],
    cc = M[spSt];
  let j = 1;
  const at = (d0: number): [number, number] => {
    const d = ((d0 % total) + total) % total;
    if (d < cum[j - 1]) j = 1;
    while (j < cum.length - 1 && cum[j] < d) j++;
    const u = (d - cum[j - 1]) / Math.max(1e-9, cum[j] - cum[j - 1]);
    return [
      X(loop[j - 1][0] + (loop[j][0] - loop[j - 1][0]) * u),
      Y(loop[j - 1][1] + (loop[j][1] - loop[j - 1][1]) * u),
    ];
  };
  const band = (dx: number, dy: number, col: string, w: number) => {
    ctx.beginPath();
    for (const [x, y] of loop) ctx.lineTo(X(x) + dx, Y(y) + dy);
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };
  band(1, 2, edge(cc), s * 4.2);
  band(0, 0, lit(cc, 0.68), s * 4.2);
  const nL = 2 * Math.round(total / PCH / 2),
    pit = total / nL;
  motion(
    ctx,
    f.ang.c * rS,
    dA('c') * rS,
    2 * PCH,
    now,
    bl,
    (sh) => {
      const off = ((sh % (2 * pit)) + 2 * pit) % (2 * pit);
      ctx.beginPath();
      for (let i = 0; i < nL; i += 2) {
        ctx.moveTo(...at(off + i * pit));
        ctx.lineTo(...at(off + (i + 1) * pit));
      }
      ctx.lineCap = 'round';
      ctx.strokeStyle = lit(cc, 1);
      ctx.lineWidth = s * 4.2;
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.beginPath();
      for (let i = 0; i < nL; i++) {
        const [x, y] = at(off + i * pit);
        ctx.moveTo(x + s * 1.1, y);
        ctx.arc(x, y, s * 1.1, 0, TAU);
      }
      ctx.fillStyle = lit(cc, 0.34);
      ctx.fill();
    },
    () => {},
  );
  /* チェーンの形: 中心の線を両側へ半分の幅だけ寄せた 2 本で囲む */
  const side = (w: number) =>
    loop.slice(1).map(([x, y], i): [number, number] => {
      const [px, py] = loop[i],
        [qx, qy] = loop[i + 2] ?? loop[1],
        n = Math.hypot(qx - px, qy - py) || 1;
      return [X(x + ((qy - py) / n) * w), Y(y - ((qx - px) / n) * w)];
    });
  hit('チェーン', `${(f.v * 3.6).toFixed(1)} km/h`, polyP(side(2.1)), polyP(side(-2.1).reverse()));
  /* 今のギアの組（N なら 1 速の組） */
  const g = f.gear || 1,
    pr = SPEC.pairs[g - 1],
    rM = (50 * pr.m) / (pr.m + pr.c),
    rC = (50 * pr.c) / (pr.m + pr.c),
    prSt = pw(f.gear > 0 && mpOn ? 'pow' : Math.abs(f.mrpm) > 5 || f.crpm > 2 ? 'spin' : 'stop'),
    phM = -f.ang.m,
    dM = -dA('m');
  shade(ctx, X(P_C[0]) + 2, Y(P_C[1]) + 4, (rC + 2.5) * s);
  wheel(
    c,
    {
      cx: P_C[0],
      cy: P_C[1],
      r: rC,
      z: pr.c,
      phi: meshPhase(phM, pr.m, pr.c, P_M, P_C),
      dphi: (-dM * pr.m) / pr.c,
      col: M[prSt],
      d: th,
      rim: rC - 5.5,
      hub: 6.5,
      holes: 5,
    },
    now,
    bl,
  );
  wheel(
    c,
    {
      cx: P_M[0],
      cy: P_M[1],
      r: rM,
      z: pr.m,
      phi: phM,
      dphi: dM,
      col: M[prSt],
      d: th,
      rim: rM - 5.5,
      hub: 6,
      holes: rM > 18 ? 4 : 0,
    },
    now,
    bl,
  );
  for (const q of [P_C, P_M])
    slab(ctx, () => circle(ctx, X(q[0]), Y(q[1]), s * 4), 1.5, edge(M[prSt]), lit(M[prSt], 1.04));
  ring(`カウンターシャフトの ${g} 速ギア ${pr.c}T`, subOf(prSt, f.crpm), P_C, rC + 2);
  ring(`メインシャフトの ${g} 速ギア ${pr.m}T`, subOf(prSt, f.mrpm), P_M, rM + 2);
  /* クラッチアウター 65T（輪だけ。中の歯車が見えるように抜く） */
  const phD = f.ang.d,
    phCO = meshPhase(phD, 19, 65, P_E, P_M),
    coSt = pw(spinD ? (mpOn ? 'pow' : 'spin') : 'stop');
  shade(ctx, X(P_M[0]) + 3, Y(P_M[1]) + 6, 59 * s, 46 * s, 0.3);
  wheel(
    c,
    {
      cx: P_M[0],
      cy: P_M[1],
      r: 56.9,
      z: 65,
      phi: phCO,
      dphi: (-dA('d') * 19) / 65,
      col: M[coSt],
      d: th * 1.2,
      rim: 0,
      hub: 0,
      holes: 0,
      ring: 46,
    },
    now,
    bl,
  );
  ring('クラッチアウター 65T', subOf(coSt, f.drpm / SPEC.p), P_M, 59, 45);
  /* 多板クラッチの板の外周（切れているときは色を失う） */
  const pc = mpOn && PW ? M.pow : M.fric;
  ctx.setLineDash([s * 9, s * 3.6]);
  ctx.lineDashOffset = -phCO * s * 41;
  ctx.beginPath();
  ctx.arc(X(P_M[0]), Y(P_M[1]), s * 41.5, 0, TAU);
  ctx.strokeStyle = lit(pc, 0.86);
  ctx.lineWidth = s * 3;
  ctx.stroke();
  ctx.setLineDash([]);
  ring('多板クラッチ', mpLabel(f), P_M, 43, 40);
  /* 遠心クラッチの底: 奥の歯車を少し沈める */
  circle(ctx, X(0), Y(0), s * 47);
  ctx.fillStyle = C.surface;
  ctx.globalAlpha = M.dark ? 0.28 : 0.1;
  ctx.fill();
  ctx.globalAlpha = 1;
  const pSt = pw(spinD ? (mpOn ? 'pow' : 'spin') : 'stop');
  wheel(
    c,
    { cx: 0, cy: 0, r: 16.6, z: 19, phi: phD, dphi: dA('d'), col: M[pSt], d: th, rim: 0, hub: 0, holes: 0 },
    now,
    bl,
  );
  ring('プライマリドライブギア 19T', subOf(pSt, f.drpm), P_E, 18.3);
  const dSt = pw(spinD ? (drumPow ? 'pow' : 'spin') : 'stop'),
    dc = M[dSt];
  shade(ctx, X(0) + 3, Y(0) + 6, 51 * s, 45 * s, 0.3);
  motion(
    ctx,
    f.ang.d,
    dA('d'),
    TAU / 8,
    now,
    bl,
    (ph) => {
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = ph + (k * TAU) / 8;
        ctx.moveTo(X(48 * Math.cos(a - 0.05)), Y(48 * Math.sin(a - 0.05)));
        ctx.lineTo(X(53 * Math.cos(a - 0.04)), Y(53 * Math.sin(a - 0.04)));
        ctx.lineTo(X(53 * Math.cos(a + 0.04)), Y(53 * Math.sin(a + 0.04)));
        ctx.lineTo(X(48 * Math.cos(a + 0.05)), Y(48 * Math.sin(a + 0.05)));
      }
      ctx.fillStyle = lit(dc, 0.72);
      ctx.fill();
    },
    () => {
      ctx.globalAlpha = 0.35;
      circle(ctx, X(0), Y(0), s * 53, s * 49);
      ctx.fillStyle = lit(dc, 0.72);
      ctx.fill('evenodd');
      ctx.globalAlpha = 1;
    },
  );
  slab(
    ctx,
    () => circle(ctx, X(0), Y(0), s * 49.8, s * 46.8),
    th * 1.2,
    edge(dc),
    sheen(ctx, X(0), Y(0), s * 50, dc, 0.98),
    'evenodd',
  );
  ring('遠心クラッチのドラム', subOf(dSt, f.drpm), P_E, 50, 46.8);
  const shSt = pw(cfOn ? 'pow' : spinE ? 'spin' : 'stop'),
    sw = shoeSw(f.rpm);
  motion(
    ctx,
    f.ang.e,
    dA('e'),
    TAU / 3,
    now,
    bl,
    (ph) => shoes3(ctx, X(0), Y(0), s, ph, f.rpm, M[shSt], M, th * 0.9),
    () => {
      ctx.globalAlpha = 0.55;
      circle(ctx, X(0), Y(0), s * (45.3 + sw * 20), s * (38.6 + sw * 20));
      ctx.fillStyle = lit(M[shSt], 0.8);
      ctx.fill('evenodd');
      circle(ctx, X(0), Y(0), s * (46 + sw * 9), s * (44.4 + sw * 9));
      ctx.fillStyle = lit(M.fric, 1);
      ctx.fill('evenodd');
      ctx.globalAlpha = 1;
    },
  );
  /* 残像になる速さでは、シューの通る輪の全体を部品の形とする */
  hit(
    'クラッチシュー（3 個）',
    `${cfl}・遠心力で外へ開く`,
    ...(bl && Math.abs(dA('e')) > TAU * 0.06
      ? [ringP(X(0), Y(0), s * (46 + sw * 9), s * (38.6 + sw * 20))]
      : shoesP(X(0), Y(0), s, f.ang.e, f.rpm)),
  );
  const ec = M[spinE ? 'spin' : 'stop'];
  motion(
    ctx,
    f.ang.e,
    dA('e'),
    TAU / 6,
    now,
    bl,
    (ph) => {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = ph + (k * TAU) / 6;
        ctx.moveTo(X(12.4 * Math.cos(a) + 1.7), Y(12.4 * Math.sin(a)));
        ctx.arc(X(12.4 * Math.cos(a)), Y(12.4 * Math.sin(a)), s * 1.7, 0, TAU);
      }
      ctx.fillStyle = owOn && PW ? lit(M.pow, 1.1) : lit(M.pin, 0.95);
      ctx.fill();
    },
    () => {
      ctx.globalAlpha = 0.5;
      circle(ctx, X(0), Y(0), s * 14, s * 11);
      ctx.fillStyle = owOn && PW ? lit(M.pow, 1) : lit(M.pin, 0.7);
      ctx.fill('evenodd');
      ctx.globalAlpha = 1;
    },
  );
  ring('ワンウェイクラッチ', owOn ? '伝達・ドラムがクランクを回す' : '空転', P_E, 15, 10);
  slab(ctx, () => circle(ctx, X(0), Y(0), s * 9.6), th, edge(ec), sheen(ctx, X(0), Y(0), 9.6 * s, ec, 1));
  ring('クランク軸（エンジンの力の入口）', `${fmt(f.rpm)} rpm`, P_E, 10);
  motion(
    ctx,
    f.ang.e,
    dA('e'),
    TAU,
    now,
    bl,
    (ph) => {
      ctx.beginPath();
      ctx.moveTo(X(0), Y(0));
      ctx.lineTo(X(8 * Math.cos(ph)), Y(8 * Math.sin(ph)));
      ctx.strokeStyle = lit(ec, 0.25);
      ctx.lineWidth = 2;
      ctx.stroke();
    },
    () => {},
  );
  if (o.cut !== false) drawCut(c, f, prev, C, o, M, now);
  if (o.labels !== false) {
    /* 狭い画面では、ラベルが拡大図の縁とクラッチアウターに重ならない所へずらす */
    const narrow = c.W < 400,
      /* 横にしたスマートフォンの全画面では図が低く、文字の間が詰まる。右に余る所へ「遠心クラッチ」とその状態を移し、エンジンの力は軸の真上から右へ書く */
      room = c.W - X(58) > 84;
    const mx = X(PR[0] + rR * 0.95),
      my = Math.min(Y(PR[1] + rR * 0.95), c.H - 17);
    rotMark(ctx, C, mx, my, -f.ang.w, -dA('w'), bl);
    text(ctx, '後輪', mx + 16, my - 9, { size: 12, col: C.ink3, C });
    const num = fmt(f.wrpm);
    text(ctx, num, mx + 16, my + 8, { size: 15, w: 700, mono: true, C });
    ctx.font = `700 15px ${C.mono}`;
    text(ctx, 'rpm', mx + 16 + ctx.measureText(num).width + 4, my + 9, { size: 11, col: C.ink3, C, mono: true });
    text(ctx, '↓ エンジンの力', room ? X(0) - 6 : X(4), Y(-62), {
      size: 12,
      w: 700,
      align: room ? 'left' : 'right',
      col: PW && drumPow && f.Te > 0.3 ? C.pow : C.ink,
      C,
    });
    if (room) text(ctx, '遠心クラッチ', X(56), Y(-4), { size: 12, col: C.ink2, C });
    else text(ctx, '遠心クラッチ', X(narrow ? -37 : -48), Y(-48), { size: 12, col: C.ink2, align: 'right', C });
    text(ctx, f.gear ? `${f.gear} 速 ${pr.m}/${pr.c}` : f.wait ? '--' : 'N', X(P_C[0] + 40), Y(P_C[1] + 34), {
      size: 13,
      w: 700,
      col: prSt === 'pow' ? C.pow : C.ink2,
      C,
    });
    ctx.font = `700 13px ${C.sans}`;
    /* 「ワンウェイ（伝達）」は長く、クラッチの下では歯車に重なるので、歯数の下へ置く */
    const cfY = cfl.startsWith('ワンウェイ') ? Y(P_C[1] + 34) + 18 : Y(narrow ? 99 : 61);
    const beside = room && !cfl.startsWith('ワンウェイ');
    text(
      ctx,
      cfl,
      beside ? X(56) : Math.min(X(36) + ctx.measureText(cfl).width / 2, c.W - 4),
      beside ? Y(-4) + 17 : cfY,
      {
        size: 13,
        w: 700,
        col: cfl !== '切断' && drumPow ? C.pow : cfl !== '切断' ? C.ink2 : C.ink3,
        align: beside ? 'left' : 'right',
        C,
      },
    );
  }
  drawHL(cv, ctx, o.hl, C);
}
