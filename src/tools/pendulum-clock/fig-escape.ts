/** 振り子時計の図: 脱進機（脱進車・アンカー）と振り子 */

import { R as ER, makeEsc, TOOTH_H, toothPts } from './esc';
import { arborAng, type Colors, circ, type Fit, PH, TR, text } from './fig';
import { arbor, crossings, gearPath } from './fig-train';
import { DEG, GEO, type Pt, type Snap, TAU, TYPES, W } from './model';

/* ===== 脱進機 ===== */
export function drawEsc(c: Fit, f: Snap, C: Colors): void {
  const { ctx, X, Y } = c,
    e = makeEsc(f.type),
    [ex, ey] = GEO.E;
  ctx.beginPath();
  for (let k = 0; k < 30; k++)
    for (const [i, [x, y]] of toothPts(f.type, e.phi0, k, f.adv).entries()) {
      if (k === 0 && i === 0) ctx.moveTo(X(ex + x), Y(ey + y));
      else ctx.lineTo(X(ex + x), Y(ey + y));
    }
  ctx.closePath();
  crossings(c, ex, ey, ER - TOOTH_H - 1.6, 3.5, 0.55, 4, -f.adv + 0.3);
  ctx.fillStyle = C.goBg;
  ctx.strokeStyle = C.go;
  ctx.lineWidth = 1.3;
  ctx.fill('evenodd');
  ctx.stroke();
  arbor(c, C, W.esc, -f.adv, PH.esc.p);
  c.hit({ id: 'esc', name: 'がんぎ車', sub: '30 歯・1 回転 30 秒' }, { c: GEO.E, r: ER + 0.5 });
}
/**
 * 隠れ線: 手前の車に隠れた歯とかなの輪郭を、細かい点線で上から重ねる。かなと車の噛み合いが車の後ろでも見える。
 * 見えている輪郭の上では実線に重なるだけで目立たない
 */
export function hiddenLines(c: Fit, f: Snap, C: Colors): void {
  const { ctx, X, Y, s } = c;
  ctx.save();
  ctx.setLineDash([2, 2]);
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.75;
  for (const id of ['bar', 'sbar', 'wi', 'w2', 'w3', 'si', 'pw', 'lw', 'ww', 'esc', 'fly']) {
    const w = W[id],
      ang = id === 'esc' ? -f.adv : arborAng(f, id),
      ph = PH[id];
    ctx.strokeStyle = TR(C, w.tr)[0];
    if (id !== 'esc' && w.z && w.r * s > 10) {
      gearPath(ctx, X, Y, w.c[0], w.c[1], w.r, w.z, ang + ph.w, w.m ?? 0.3);
      ctx.stroke();
    }
    if (w.pin && (w.r * s > 10 || id === 'fly')) {
      const pm = w.pin.m;
      gearPath(ctx, X, Y, w.c[0], w.c[1], (w.pin.z * pm) / 2, w.pin.z, ang + ph.p, pm);
      ctx.strokeStyle = C.ink2;
      ctx.stroke();
    }
  }
  ctx.restore();
}
/**
 * アンクル: 支点のボス・2 本の腕・爪を 1 つの鋼の部品として描く（輪郭を先に太く引き、上から塗って継ぎ目を消す）。
 * グラハム式の爪は支点を中心とする円弧の板、リコイル式は先の細い斜めの板、ブロコ式は腕の先の半円のピン。
 * 腕は支点から爪の根元（歯から遠い端）へ、がんぎ車をまたぐ弓なりに伸ばす
 */
export function drawAnchor(c: Fit, f: Snap, C: Colors): void {
  const { ctx, X, Y, s } = c,
    e = makeEsc(f.type),
    [px, py] = GEO.P,
    th = f.th,
    tr = (p: Pt): Pt => [
      px + p[0] * Math.cos(th) - p[1] * Math.sin(th),
      py + p[0] * Math.sin(th) + p[1] * Math.cos(th),
    ];
  const parts: Pt[][] = [],
    roots: Pt[] = [],
    tips: Pt[] = [];
  /* 外形を持つ型（リコイル式・ブロコ式）はそれを 1 枚の板として描く。吹き出しの位置は爪の中ほど */
  if (e.body) {
    parts.push(e.body);
    for (const p of e.pal) {
      const n = p.pts.length;
      tips.push([p.pts.reduce((a, q) => a + q[0], 0) / n, p.pts.reduce((a, q) => a + q[1], 0) / n]);
    }
  }
  for (let i = 0; i < 2 && !e.body; i++) {
    const sh = e.show[i],
      /* 面は 25 点。腕は面の 20 点目と、その向かいの裏の点の中ほどに付け、板と重ねて継ぎ目を消す */
      opp = e.pin
        ? sh[0]
        : sh
            .slice(25)
            .reduce(
              (b, p) =>
                Math.hypot(p[0] - sh[20][0], p[1] - sh[20][1]) < Math.hypot(b[0] - sh[20][0], b[1] - sh[20][1]) ? p : b,
              sh[25],
            ),
      root: Pt = e.pin ? e.pin[i].c : [(sh[20][0] + opp[0]) / 2, (sh[20][1] + opp[1]) / 2],
      L = Math.hypot(root[0], root[1]),
      wb = e.pin ? 1.2 : 2.6,
      wt = e.pin ? 0.9 : f.type === 'graham' ? 1.1 : 1.5,
      nx = -root[1] / L,
      ny = root[0] / L,
      side = i === 0 ? -1 : 1,
      /* ブロコ式の腕はまっすぐ、ほかは弓なり */
      bow = e.pin ? 0 : 2.2,
      mid: Pt = [root[0] / 2 + nx * bow * side, root[1] / 2 + ny * bow * side],
      band: Pt[] = [],
      back: Pt[] = [];
    roots.push(root);
    tips.push(e.pin ? e.pin[i].c : sh[0]);
    for (let k = 0; k <= 16; k++) {
      const t = k / 16,
        q: Pt = [2 * (1 - t) * t * mid[0] + t * t * root[0], 2 * (1 - t) * t * mid[1] + t * t * root[1]],
        dx = 2 * (1 - t) * mid[0] + 2 * t * (root[0] - mid[0]),
        dy = 2 * (1 - t) * mid[1] + 2 * t * (root[1] - mid[1]),
        dl = Math.hypot(dx, dy) || 1,
        hw = (wb + (wt - wb) * t) / 2;
      band.push([q[0] - (dy / dl) * hw, q[1] + (dx / dl) * hw]);
      back.push([q[0] + (dy / dl) * hw, q[1] - (dx / dl) * hw]);
    }
    parts.push([...band, ...back.reverse()]);
    if (!e.pin) parts.push(sh);
  }
  const path = (pts: readonly Pt[]) => {
    for (const [k, p] of pts.entries()) {
      const [x, y] = tr(p);
      if (k) ctx.lineTo(X(x), Y(y));
      else ctx.moveTo(X(x), Y(y));
    }
    ctx.closePath();
  };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const p of parts) path(p);
  /* 外形のない型（グラハム式）は支点のボスを足す */
  if (!e.body)
    circ(
      ctx,
      (x) => X(px + x),
      (y) => Y(py + y),
      s,
      0,
      0,
      2.6,
    );
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = C.steel2;
  ctx.fill('nonzero');
  /* 爪（歯が当たる所）は腕と色を分け、歯が当たっている間は赤く塗る */
  for (let i = 0; i < 2; i++) {
    const on = f.Fn[i] > 1e-4;
    ctx.beginPath();
    path(e.pal[i].pts);
    ctx.fillStyle = on ? C.hot : C.surface;
    ctx.strokeStyle = on ? C.hot : C.ink2;
    ctx.lineWidth = 1.2;
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  circ(ctx, X, Y, s, px, py, 0.7);
  ctx.fillStyle = C.surface;
  ctx.fill();
  ctx.restore();
  c.hit({ id: 'anc', name: 'アンクル', sub: `${TYPES[f.type].name}・振り子と一緒に揺れる` }, { c: [px, py - 6], r: 9 });
  for (let i = 0; i < 2; i++)
    c.hit(
      {
        id: i ? 'palR' : 'palL',
        name: i ? '出爪' : '入爪',
        sub: f.Fn[i] > 1e-4 ? '歯が当たっている' : '歯から離れている',
      },
      { c: tr(tips[i]), r: 1.8 },
    );
}
/** 振り子。図の竿は 130 mm に縮める（計算は 248 mm）。振れの角は計算どおり */
export function drawPendulum(c: Fit, f: Snap, C: Colors, full: boolean): void {
  const { ctx, X, Y, s } = c,
    [sx, sy] = GEO.SUS,
    th = f.th,
    Ld = 130,
    pt = (d: number): Pt => [sx + Math.sin(th) * d, sy - Math.cos(th) * d];
  ctx.save();
  ctx.lineCap = 'round';
  /*
   * 吊り台（裏の受けに留めた台）と、そこに挟んだ薄い吊りばね。振り子はばねの下の端から下がり、
   * ばねが曲がる所（挟み金の下の端、sy）が振れの支点になる
   */
  ctx.fillStyle = C.steel2;
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(X(sx - 4.5), Y(sy + 6.5), 9 * s, 3 * s);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = C.ink2;
  ctx.fillRect(X(sx - 1.6), Y(sy + 3.5), 3.2 * s, 3 * s);
  ctx.strokeStyle = C.steel;
  ctx.lineWidth = Math.max(1.2, 0.5 * s);
  ctx.beginPath();
  ctx.moveTo(X(sx), Y(sy + 0.5));
  ctx.lineTo(X(pt(6)[0]), Y(pt(6)[1]));
  ctx.stroke();
  /* 支点: ばねの曲がる所 */
  ctx.beginPath();
  circ(ctx, X, Y, s, sx, sy, 0.9);
  ctx.fillStyle = C.surface;
  ctx.fill();
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = C.line2;
  ctx.lineWidth = Math.max(1.4, 0.9 * s);
  ctx.beginPath();
  ctx.moveTo(X(pt(6)[0]), Y(pt(6)[1]));
  ctx.lineTo(X(pt(Ld)[0]), Y(pt(Ld)[1]));
  ctx.stroke();
  /* 竿受け: アンクルの軸から下へ伸び、竿をはさむ（機械の裏） */
  const [px, py] = GEO.P;
  ctx.strokeStyle = C.steel;
  ctx.lineWidth = Math.max(1.2, 0.8 * s);
  ctx.beginPath();
  ctx.moveTo(X(px), Y(py));
  ctx.lineTo(X(px + Math.sin(th) * 30), Y(py - Math.cos(th) * 30));
  ctx.stroke();
  /* 先の二股で竿をはさむ */
  const ux = Math.sin(th),
    uy = -Math.cos(th),
    nx = Math.cos(th),
    ny = Math.sin(th),
    ex = px + ux * 30,
    ey = py + uy * 30;
  ctx.beginPath();
  for (const k of [-1, 1]) {
    ctx.moveTo(X(ex), Y(ey));
    ctx.lineTo(X(ex + nx * 1.8 * k), Y(ey + ny * 1.8 * k));
    ctx.lineTo(X(ex + nx * 1.8 * k + ux * 3.5), Y(ey + ny * 1.8 * k + uy * 3.5));
  }
  ctx.stroke();
  c.hit(
    { id: 'crutch', name: '竿受け', sub: 'アンクルの軸から下り、先の二股で振り子の竿をはさむ' },
    { c: [ex, ey + 1.5], r: 3 },
  );
  const [bx, by] = pt(Ld);
  ctx.beginPath();
  ctx.arc(X(bx), Y(by), 22 * s, 0, TAU);
  ctx.fillStyle = C.inset;
  ctx.fill();
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(X(bx), Y(by), 15 * s, 0, TAU);
  ctx.strokeStyle = C.line2;
  ctx.lineWidth = 1;
  ctx.stroke();
  if (full)
    text(ctx, `${Math.abs(th / DEG).toFixed(1)}°`, X(bx), Y(by), {
      size: 15,
      mono: true,
      align: 'center',
      C,
      col: C.ink2,
    });
  ctx.restore();
  c.hit(
    { id: 'rod', name: '振り子の竿', sub: '長さ 248 mm（図は短く描く）' },
    { box: [Math.min(sx, bx) - 2, by + 22, Math.max(sx, bx) + 2, GEO.plate[1]] },
  );
  c.hit(
    { id: 'susp', name: '吊りばねと吊り台', sub: '薄い板ばねで振り子を吊る。ばねの曲がる所が振れの支点' },
    { c: [sx, sy + 3], r: 4 },
  );
  c.hit(
    { id: 'bob', name: '振り子のおもり', sub: `120 g・振り角 ±${f.A.toFixed(2)}°・ドラッグでつかむ` },
    { c: [bx, by], r: 22 },
  );
}
