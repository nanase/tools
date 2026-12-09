/** 変速機のページの図: 遠心クラッチの拡大図（シューの開きとドラム） */

import { type Colors, cfLabel, type Fit, fmt, type St, spun, style, subOf, TAU, text, type View } from './fig';
import { clamp, type Snap } from './model';

/** シューの支点の半径 */
export const SHOE_RP = 37;
/**
 * シューの開き [rad]。止まっているときは先端が内へ引かれてドラムから離れ、回転が上がると遠心力で外へ開いてドラムに当たる。
 * 負は閉じる向き、正は開く向き
 */
export const shoeSw = (rpm: number) => 0.09 * clamp((rpm - 1500) / 500, 0, 1) - 0.045;
/** 支点の角 t0・開き sw のシューの上の点（ドラムと同心の半径 r・支点からの角 u）。原点はクランクの中心 */
export function shoePt(t0: number, sw: number, r: number, u: number): [number, number] {
  const lx = r * Math.cos(u) - SHOE_RP,
    ly = r * Math.sin(u),
    a = t0 - sw;
  return [
    SHOE_RP * Math.cos(t0) + lx * Math.cos(a) - ly * Math.sin(a),
    SHOE_RP * Math.sin(t0) + lx * Math.sin(a) + ly * Math.cos(a),
  ];
}
export function drawCut(c: Fit, f: Snap, prev: Snap | null, C: Colors, o: View): void {
  const { ctx, X, Y, hits } = c;
  const bx = X(-300),
    by = Y(-72),
    bw = X(-118) - bx,
    bh = Y(54) - by;
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = C.ink3;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(bx + bw, by + bh * 0.35);
  ctx.lineTo(X(-42), Y(-16));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = C.screen;
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 5);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx + 1, by + 1, bw - 2, bh - 2);
  ctx.clip();
  /* クランクと一緒に回るカメラで見た遠心クラッチ。ドラムだけがクランクとの差で回る */
  const k = (bh * 0.62) / 50,
    cx = bx + bw * 0.6,
    cy = by + bh * 0.72,
    P = (r: number, a: number): [number, number] => [cx + k * r * Math.cos(a), cy + k * r * Math.sin(a)];
  const PW = o.path !== false,
    cfl = cfLabel(f),
    on = cfl.startsWith('接触'),
    blur = o.blur !== false;
  const dSt: St = f.drpm > 5 ? (on && PW ? 'pow' : 'spin') : 'stop',
    dy = style(C, dSt);
  ctx.strokeStyle = dy.s;
  ctx.lineWidth = k * 3;
  ctx.beginPath();
  ctx.arc(cx, cy, k * 49.5, 0, TAU);
  ctx.stroke();
  const rel = f.ang.d - f.ang.e,
    drel = prev ? f.ang.d - prev.ang.d - (f.ang.e - prev.ang.e) : 0;
  ctx.lineWidth = 1.6;
  spun(
    ctx,
    rel,
    drel,
    TAU / 12,
    (ph) => {
      for (let i = 0; i < 12; i++) {
        const a = ph + (i * TAU) / 12,
          [x0, y0] = P(51, a),
          [x1, y1] = P(55, a);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    },
    () => {
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = k * 4;
      ctx.beginPath();
      ctx.arc(cx, cy, k * 53, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
    blur,
  );
  hits.push({ id: 'drum', name: '遠心クラッチのドラム', sub: subOf(dSt, f.drpm), t: 'c', a: [cx, cy, k * 56, k * 47] });
  /* シュー 3 個（止まって見える）・ばね・ハブ */
  const open = clamp((f.rpm - 1500) / 500, 0, 1),
    sw = shoeSw(f.rpm),
    rp = SHOE_RP,
    sSt: St = on && PW ? 'pow' : f.rpm > 5 ? 'spin' : 'stop',
    sy = style(C, sSt);
  for (let i = 0; i < 3; i++) {
    const t0 = -Math.PI * 0.95 + (i * TAU) / 3,
      pv = P(rp, t0);
    ctx.save();
    ctx.translate(pv[0], pv[1]);
    ctx.rotate(t0 - sw);
    const arcPts = (r: number) => {
      const q: [number, number][] = [];
      for (let j = 0; j <= 14; j++) {
        const u = (j / 14) * 1.55;
        q.push([k * (r * Math.cos(u) - rp), k * r * Math.sin(u)]);
      }
      return q;
    };
    const outer = arcPts(46.3),
      inner = arcPts(39);
    ctx.beginPath();
    outer.forEach(([x, y], j) => {
      if (j) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    for (const [x, y] of [...inner].reverse()) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = sy.f;
    ctx.strokeStyle = sy.s;
    ctx.lineWidth = sy.w;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    outer.forEach(([x, y], j) => {
      if (j) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.strokeStyle = C.fric;
    ctx.lineWidth = k * 1.8;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = C.ink2;
    ctx.beginPath();
    ctx.arc(pv[0], pv[1], k * 2.4, 0, TAU);
    ctx.fill();
    /* ばねはシューの先端と、隣のシューの支点のピンを結ぶ */
    const [sx0, sy0] = shoePt(t0, sw, 41.5, 1.4),
      q0: [number, number] = [cx + k * sx0, cy + k * sy0],
      q1 = P(rp, t0 + TAU / 3);
    ctx.strokeStyle = C.ink3;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(q0[0], q0[1]);
    for (let j = 1; j < 10; j++) {
      const u = j / 10,
        nx = -(q1[1] - q0[1]),
        ny = q1[0] - q0[0],
        L = Math.hypot(nx, ny),
        n = (j % 2 ? 1 : -1) * k * 2;
      ctx.lineTo(q0[0] + (q1[0] - q0[0]) * u + (n * nx) / L, q0[1] + (q1[1] - q0[1]) * u + (n * ny) / L);
    }
    ctx.lineTo(q1[0], q1[1]);
    ctx.stroke();
    ctx.fillStyle = C.ink2;
    ctx.beginPath();
    ctx.arc(q0[0], q0[1], k * 1.5, 0, TAU);
    ctx.fill();
  }
  /* 支点のピンはばねの端より手前に描く */
  ctx.fillStyle = C.ink2;
  for (let i = 0; i < 3; i++) {
    const pv = P(rp, -Math.PI * 0.95 + (i * TAU) / 3);
    ctx.beginPath();
    ctx.arc(pv[0], pv[1], k * 2.4, 0, TAU);
    ctx.fill();
  }
  hits.push({
    id: 'shoe',
    name: 'クラッチシュー（3 個）',
    sub: `${cfl}・遠心力で外へ開く`,
    t: 'c',
    a: [cx, cy, k * 47, k * 36],
  });
  ctx.fillStyle = C.surface;
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, k * 16, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, k * 9, 0, TAU);
  ctx.stroke();
  hits.push({
    id: 'crank',
    name: 'クランク軸（エンジンの力の入口）',
    sub: `${fmt(f.rpm)} rpm`,
    t: 'c',
    a: [cx, cy, k * 16, 0],
  });
  /* 上のシューに遠心力（外へ）とばねの力（内へ） */
  const ta = -Math.PI * 0.95 + 0.9,
    [ax, ay] = P(43, ta),
    ux = Math.cos(ta),
    uy = Math.sin(ta),
    fc = Math.min(1.7, (f.rpm / 2000) ** 2);
  const arrow = (x: number, y: number, len: number, col: string) => {
    const ex = x + ux * len,
      ey = y + uy * len,
      sg = Math.sign(len);
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex + ux * sg * 7, ey + uy * sg * 7);
    ctx.lineTo(ex - uy * 4.5, ey + ux * 4.5);
    ctx.lineTo(ex + uy * 4.5, ey - ux * 4.5);
    ctx.fill();
  };
  arrow(ax - uy * 6, ay + ux * 6, 22 * fc, C.ch1);
  arrow(ax + uy * 6, ay - ux * 6, -16, C.ch2);
  ctx.restore();
  text(ctx, cfl, bx + 8, by + 14, { size: 13, w: 700, C, col: on ? C.pow : C.ink, halo: false });
  const gap = Math.max(0, 47 - (41.6 + 5.4 * open));
  text(
    ctx,
    on ? (cfl === '接触（滑走）' ? `差 ${fmt(f.rpm - f.drpm)} rpm` : '差 0 rpm') : `すき間 ${gap.toFixed(1)} mm`,
    bx + 8,
    by + 31,
    { size: 12, mono: true, C, col: C.ink2, halo: false },
  );
  const lx = bx + 8,
    ly = by + bh - 26;
  ctx.fillStyle = C.ch1;
  ctx.fillRect(lx, ly - 1, 12, 3);
  text(ctx, '遠心力', lx + 16, ly, { size: 11, C, col: C.ink2 });
  ctx.fillStyle = C.ch2;
  ctx.fillRect(lx, ly + 15, 12, 3);
  text(ctx, 'ばね', lx + 16, ly + 16, { size: 11, C, col: C.ink2 });
}
