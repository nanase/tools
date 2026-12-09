/** 振り子時計の図: 歯車（輪列・香箱・軸） */

import { arborAng, at, type Colors, circ, type Fit, PERIOD, PH, subOf, TR } from './fig';
import { type Pt, type Snap, SPRING, TAU, type Wheel } from './model';

/* ===== 歯車 ===== */
/** 時計の歯車の輪郭（先の丸い歯） */
export function gearPath(
  ctx: CanvasRenderingContext2D,
  X: (x: number) => number,
  Y: (y: number) => number,
  cx: number,
  cy: number,
  r: number,
  z: number,
  phi: number,
  m: number,
): void {
  const rr = r - 1.15 * m,
    pa = TAU / z,
    sh: Pt[] = [
      [rr, -0.5],
      [rr, -0.3],
      [r - 0.15 * m, -0.24],
      [r + 0.6 * m, -0.15],
      [r + 0.95 * m, -0.05],
      [r + 0.95 * m, 0.05],
      [r + 0.6 * m, 0.15],
      [r - 0.15 * m, 0.24],
      [rr, 0.3],
    ];
  ctx.beginPath();
  for (let k = 0; k < z; k++) {
    const a = phi + k * pa;
    for (let i = 0; i < sh.length; i++) {
      const [rad, u] = sh[i],
        t = a + u * pa,
        x = X(cx + rad * Math.cos(t)),
        y = Y(cy + rad * Math.sin(t));
      if (k === 0 && i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.closePath();
}
/** スポークの間の抜きを今の道に足す */
export function crossings(
  c: Fit,
  cx: number,
  cy: number,
  rim: number,
  hub: number,
  half: number,
  n: number,
  ang: number,
): void {
  const { ctx, X, Y } = c;
  for (let k = 0; k < n; k++) {
    const a0 = ang + (k * TAU) / n,
      a1 = a0 + TAU / n,
      da = Math.asin(Math.min(0.9, half / hub)),
      db = Math.asin(Math.min(0.9, half / rim));
    ctx.moveTo(X(cx + rim * Math.cos(a0 + db)), Y(cy + rim * Math.sin(a0 + db)));
    for (let i = 0; i <= 16; i++) {
      const t = a0 + db + ((a1 - a0 - 2 * db) * i) / 16;
      ctx.lineTo(X(cx + rim * Math.cos(t)), Y(cy + rim * Math.sin(t)));
    }
    for (let i = 0; i <= 8; i++) {
      const t = a1 - da - ((a1 - a0 - 2 * da) * i) / 8;
      ctx.lineTo(X(cx + hub * Math.cos(t)), Y(cy + hub * Math.sin(t)));
    }
    ctx.closePath();
  }
}
/** 軸のかなと軸 */
export function arbor(c: Fit, C: Colors, w: Wheel, ang: number, ph: number): void {
  const { ctx, X, Y, s } = c;
  if (w.pin && w.r * s > 10) {
    const pm = w.pin.m;
    gearPath(ctx, X, Y, w.c[0], w.c[1], (w.pin.z * pm) / 2, w.pin.z, ang + ph, pm);
    ctx.fillStyle = C.steel;
    ctx.fill();
  }
  ctx.beginPath();
  circ(ctx, X, Y, s, w.c[0], w.c[1], w.pin ? 0.45 : 0.9);
  ctx.fillStyle = w.pin ? C.surface : C.steel;
  ctx.fill();
}
/** 車（スポーク付き）。数取り車は裏板の外なので線だけ */
export function drawWheel(c: Fit, f: Snap, w: Wheel, C: Colors): void {
  const { ctx, X, Y, s } = c,
    ang = arborAng(f, w.id),
    [col, bg] = TR(C, w.tr),
    ph = PH[w.id],
    m = w.m ?? 0.3,
    tiny = s * w.r < 10;
  ctx.save();
  if (tiny) {
    ctx.beginPath();
    circ(ctx, X, Y, s, w.c[0], w.c[1], w.r);
  } else gearPath(ctx, X, Y, w.c[0], w.c[1], w.r, w.z ?? 1, ang + ph.w, m);
  if (w.back) {
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    if (w.spk)
      crossings(
        c,
        w.c[0],
        w.c[1],
        w.r - 1.15 * m - Math.max(0.9, w.r * 0.1),
        Math.max(1.6, w.r * 0.2),
        Math.max(0.35, w.r * 0.045),
        w.spk,
        ang + ph.w,
      );
    ctx.fillStyle = bg;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.3;
    ctx.fill('evenodd');
    ctx.stroke();
  }
  ctx.restore();
  /* ピン車のピンは時打ちの部品（strikeParts）で、ハンマーの計算と同じ位置に描く */
  arbor(c, C, w, ang, ph.p);
  c.hit({ id: w.id, name: w.name, sub: subOf(w) }, { c: w.c, r: w.r + 1 });
}
/** 香箱とゼンマイ。ゼンマイは巻いてあるほど芯に寄る */
export function drawBarrel(c: Fit, f: Snap, w: Wheel, C: Colors): void {
  const { ctx, X, Y, s } = c,
    ang = arborAng(f, w.id),
    [col, bg] = TR(C, w.tr),
    n = w.id === 'bar' ? f.nT : f.nS;
  gearPath(ctx, X, Y, w.c[0], w.c[1], w.r, w.z ?? 1, ang, w.m ?? 0.5);
  circ(ctx, X, Y, s, w.c[0], w.c[1], w.r - 2.2, true);
  ctx.fillStyle = bg;
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.3;
  ctx.fill('evenodd');
  ctx.stroke();
  const u = Math.min(1, Math.max(0, n / SPRING.N)),
    turns = 11,
    a0 = 3.2 + (1 - u) * 6.5,
    a1 = w.r - 2.6 - u * 7.5,
    arb = -n * TAU,
    N = turns * 48;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const t = i / N,
      r = a0 + (a1 - a0) * t ** 0.9,
      a = arb * (1 - t) + ang * t + t * turns * TAU,
      x = X(w.c[0] + r * Math.cos(a)),
      y = Y(w.c[1] + r * Math.sin(a));
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = C.steel;
  ctx.lineWidth = Math.max(0.8, 0.3 * s);
  ctx.stroke();
  /* 芯・角穴・角穴車（こはぜの歯 24） */
  ctx.beginPath();
  circ(ctx, X, Y, s, w.c[0], w.c[1], 3);
  ctx.fillStyle = C.inset;
  ctx.fill();
  ctx.strokeStyle = C.steel;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const p = at(w.c, 1.4 * Math.SQRT2, arb + Math.PI / 4 + (k * TAU) / 4);
    if (k) ctx.lineTo(X(p[0]), Y(p[1]));
    else ctx.moveTo(X(p[0]), Y(p[1]));
  }
  ctx.closePath();
  ctx.fillStyle = C.steel;
  ctx.fill();
  ctx.beginPath();
  for (let k = 0; k < 24; k++) {
    const a = arb + (k * TAU) / 24,
      b = a + TAU / 24,
      p0 = at(w.c, 4.7, a),
      p1 = at(w.c, 5.6, b - 0.02),
      p2 = at(w.c, 4.7, b);
    if (k) ctx.lineTo(X(p0[0]), Y(p0[1]));
    else ctx.moveTo(X(p0[0]), Y(p0[1]));
    ctx.lineTo(X(p1[0]), Y(p1[1]));
    ctx.lineTo(X(p2[0]), Y(p2[1]));
  }
  ctx.closePath();
  ctx.stroke();
  c.hit(
    { id: w.id, name: w.name, sub: `ゼンマイ 残り ${n.toFixed(1)} 回転・1 回転 ${PERIOD[w.id]}` },
    { c: w.c, r: w.r + 1 },
  );
}
