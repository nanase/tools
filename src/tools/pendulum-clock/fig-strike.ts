/** 振り子時計の図: 時打ち（ゴング・ハンマー・調速機・連動の部品） */

import { arborAng, at, type Colors, circ, type Fit, minutesOf, PH, rotP } from './fig';
import { arbor, gearPath } from './fig-train';
import {
  GEO,
  HAM,
  hamAngle,
  hPinsAt,
  liftAt,
  lockByLift,
  lockByRim,
  type Pt,
  SK,
  SLOT,
  type Snap,
  TAU,
  W,
  wPinAt,
} from './model';

/* ===== 時打ち ===== */
/** ゴング: 鋼線を機械の後ろで渦巻きにしたもの。根元はゴングの台 */
/** over: 部品の上から点線で重ね、後ろに隠れた所も見せる */
export function drawGong(c: Fit, f: Snap, C: Colors, over = false): void {
  const { ctx, X, Y, s } = c,
    b = GEO.gongBase,
    g = GEO.gongC,
    r0 = Math.hypot(b[0] - g[0], b[1] - g[1]),
    a0 = Math.atan2(b[1] - g[1], b[0] - g[0]),
    hit = f.hamT < 0.4,
    amp = hit ? 0.5 * Math.exp(-f.hamT / 0.12) * Math.sin(f.hamT * 2 * Math.PI * 60) : 0;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 260; i++) {
    const t = i / 260,
      r = r0 - 11 * t + amp * Math.sin(t * Math.PI * 3),
      a = a0 - t * 1.55 * TAU,
      x = X(g[0] + r * Math.cos(a)),
      y = Y(g[1] + r * Math.sin(a));
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  /* 裏板の外にあるので、打った直後のほかは細い破線。上から重ねるときは薄い点線 */
  if (over) {
    ctx.strokeStyle = hit ? C.hot : C.ink3;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.strokeStyle = hit ? C.hot : C.ink3;
  ctx.lineWidth = hit ? Math.max(1.5, 1.2 * s) : Math.max(1.2, 0.6 * s);
  if (!hit) ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  /* ゴングの台 */
  ctx.fillStyle = C.ink2;
  ctx.beginPath();
  ctx.roundRect(X(b[0] - 4), Y(b[1] + 3), 8 * s, 6 * s, 1.5 * s);
  ctx.fill();
  ctx.restore();
  c.hit({ id: 'gong', name: 'ゴング', sub: '鋼線 2.3 mm・長さ 1.4 m の渦巻き' }, { c: b, r: 6 });
}
/** レバー。halo: 後ろの部品の上を通るとき、まわりを背景の色で縁取って前にあることを示す */
function lever(c: Fit, C: Colors, pts: Pt[], w: number, col: string, halo = false): void {
  const { ctx, X, Y, s } = c;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const go = () => {
    ctx.beginPath();
    for (const [i, p] of pts.entries()) {
      if (i) ctx.lineTo(X(p[0]), Y(p[1]));
      else ctx.moveTo(X(p[0]), Y(p[1]));
    }
  };
  if (halo) {
    go();
    ctx.strokeStyle = C.screen;
    ctx.lineWidth = Math.max(5, w * s + 6);
    ctx.stroke();
  }
  go();
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = Math.max(2.5, w * s + 2);
  ctx.stroke();
  go();
  ctx.strokeStyle = col;
  ctx.lineWidth = Math.max(1.5, w * s);
  ctx.stroke();
  ctx.restore();
}
/** レバーの支点: レバーと同じ色の丸い座に、軸の黒い穴 */
function pivot(c: Fit, C: Colors, p: Pt, col: string): void {
  const { ctx, X, Y, s } = c;
  ctx.beginPath();
  circ(ctx, X, Y, s, p[0], p[1], 1.4);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  circ(ctx, X, Y, s, p[0], p[1], 0.5);
  ctx.fillStyle = C.ink;
  ctx.fill();
}
function pinDot(c: Fit, C: Colors, p: Pt, r: number, col = C.steel): void {
  const { ctx, X, Y, s } = c;
  ctx.beginPath();
  circ(ctx, X, Y, s, p[0], p[1], r);
  ctx.fillStyle = col;
  ctx.fill();
}
export function strikeParts(c: Fit, f: Snap, C: Colors): void {
  const { ctx, X, Y, s } = c,
    lw = W.lw,
    cw = W.cw,
    ccw = f.s % 90;
  /* 止め車の切り欠きのカム: s が整数（止めた所）で切り欠きが止めの爪の向きに来る */
  const ca = arborAng(f, 'lw') + SK.detA + SK.cam.off,
    { R: cR, floor: cF, half } = SK.cam;
  ctx.beginPath();
  for (let i = 0; i <= 96; i++) {
    const t = (i / 96) * TAU,
      d = Math.abs(((t + Math.PI) % TAU) - Math.PI),
      r = d < half ? cF : cR,
      x = X(lw.c[0] + r * Math.cos(ca + t)),
      y = Y(lw.c[1] + r * Math.sin(ca + t));
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = C.surface;
  ctx.strokeStyle = C.st;
  ctx.lineWidth = 1.2;
  ctx.fill();
  ctx.stroke();
  /* 数取り車の溝: 尾の下に来た溝 p は角 tailA。数取り車は時計回りに回る */
  ctx.save();
  ctx.strokeStyle = C.st;
  ctx.lineWidth = 1.2;
  for (const p of SLOT) {
    const a = SK.tailA - ((ccw - p) * TAU) / 90,
      q0 = at(cw.c, cw.r + 0.3, a),
      q1 = at(cw.c, cw.r - SK.slot.depth, a);
    ctx.beginPath();
    ctx.moveTo(X(q0[0]), Y(q0[1]));
    ctx.lineTo(X(q1[0]), Y(q1[1]));
    ctx.stroke();
  }
  ctx.restore();
  /* 予告車の予告ピン */
  const wp = wPinAt(f.s);
  pinDot(c, C, wp, SK.wPin.r);
  /* ピン車のピン（ハンマーの尾を押す） */
  for (const p of hPinsAt(f.s)) pinDot(c, C, p, SK.hPin.r);
  /* 持ち上げレバー: 先を筒かなのピンに押されて上がる。G で止めレバーを押し、旗の指で予告ピンを止める */
  const phi = f.lift,
    rl = (p: Pt) => rotP(SK.L, p, phi),
    { G, Ft } = liftAt(phi),
    tip = rl(SK.tip);
  /* 止めレバー: 持ち上げレバーの G と数取り車の縁のうち、高く押すほうで上がる。爪は止め車の切り欠きへ、尾は溝へ */
  const psi = Math.max(lockByLift(phi), lockByRim(ccw)),
    rk = (p: Pt) => rotP(SK.K, p, -psi),
    tail = rk(SK.tail),
    det = rk(SK.det);
  /* 尾は同じ軸の裏板の外（数取り車の側）にあるので薄く描く */
  ctx.save();
  ctx.globalAlpha = 0.5;
  lever(c, C, [SK.K, tail], 1.0, C.st);
  pinDot(c, C, tail, SK.tailR, C.st);
  ctx.restore();
  lever(c, C, [SK.K, rk(SK.wpt), det], 1.0, C.st);
  pinDot(c, C, det, SK.detR, C.st);
  pivot(c, C, SK.K, C.st);
  /* 持ち上げレバーは止めレバーの手前の面にあり、裏へ出したピン G で止めレバーの腕を押す */
  lever(c, C, [tip, SK.L, G], 0.9, C.mw, true);
  lever(c, C, [SK.L, rl(SK.fk), rl(SK.F), Ft], 0.9, C.mw, true);
  pinDot(c, C, tip, SK.tipR, C.mw);
  pinDot(c, C, G, SK.gR, C.steel);
  pivot(c, C, SK.L, C.mw);
  const lockSub = psi > 0.01 ? '上がっている' : '尾が数取り車の溝に、爪が止め車の切り欠きに入っている';
  c.hit({ id: 'lock', name: '止めレバー', sub: lockSub }, { c: SK.K, r: 3 });
  c.hit({ id: 'lock', name: '止めレバー', sub: lockSub }, { c: det, r: 2 });
  c.hit({ id: 'lock', name: '止めレバー', sub: lockSub }, { c: tail, r: 2 });
  c.hit(
    { id: 'lift', name: '持ち上げレバー', sub: '筒かなのピンで上がり、正時と 30 分ちょうどに落ちる' },
    { c: SK.L, r: 3 },
  );
  c.hit({ id: 'lift', name: '持ち上げレバー', sub: '旗の指で予告ピンを止める' }, { c: Ft, r: 2 });
  c.hit({ id: 'lift', name: '持ち上げレバー', sub: 'ピンで止めレバーを押し上げる' }, { c: G, r: 2 });
  c.hit({ id: 'wpin', name: '予告ピン', sub: '予告の間は持ち上げレバーの旗で止まる' }, { c: wp, r: 1.5 });
  /* ハンマー: 尾をピン車のピンに押されて上がり、ピンが外れると落ちてゴングを打ち、少し戻って休む */
  let ha = hamAngle(f.s);
  const hit = HAM.hit;
  /* 外れてから 0.02 秒で落ちて当たり、0.015 秒触れてから、0.035 秒で休む位置へ戻る */
  if (f.hamT < 0.02) ha = HAM.max + (hit - HAM.max) * (f.hamT / 0.02);
  else if (f.hamT < 0.035) ha = hit;
  else if (f.hamT < 0.07) ha = hit * (1 - (f.hamT - 0.035) / 0.035);
  const rh = (p: Pt) => rotP(SK.H, p, -ha),
    head = rh(SK.head),
    htail = rh(SK.htail);
  lever(c, C, [htail, SK.H, head], 1.1, C.steel2);
  pinDot(c, C, htail, SK.htailR, C.steel2);
  pivot(c, C, SK.H, C.steel2);
  ctx.beginPath();
  ctx.ellipse(X(head[0]), Y(head[1]), SK.headR * s, SK.headR * s, 0, 0, TAU);
  ctx.fillStyle = C.ink2;
  ctx.fill();
  c.hit({ id: 'ham', name: 'ハンマー', sub: 'ピン車のピンで持ち上がり、外れるとゴングを打つ' }, { c: head, r: 3 });
  c.hit({ id: 'ham', name: 'ハンマー', sub: 'ピン車のピンで持ち上がり、外れるとゴングを打つ' }, { c: SK.H, r: 2.5 });
}
/** 風切り: 正面から見ると、軸のまわりに回る板 */
export function drawFly(c: Fit, f: Snap, C: Colors): void {
  const { ctx, X, Y, s } = c,
    w = W.fly,
    a = arborAng(f, 'fly'),
    /* 1 秒に 4 回転より速いと、こまごとの羽の向きが飛んで逆に回って見える。ぶれた円盤だけを描く */
    fast = (f.sst === 'run' || f.sst === 'warn0') && 64 * f.sw > 4;
  ctx.save();
  if (fast) {
    ctx.beginPath();
    circ(ctx, X, Y, s, w.c[0], w.c[1], 6.5);
    ctx.fillStyle = C.stBg;
    ctx.fill();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = C.st;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const ux = Math.cos(a),
    uy = Math.sin(a),
    p = fast
      ? []
      : (
          [
            [-6.5, -0.8],
            [6.5, -0.8],
            [6.5, 0.8],
            [-6.5, 0.8],
          ] as Pt[]
        ).map(([l, h]) => [w.c[0] + ux * l - uy * h, w.c[1] + uy * l + ux * h] as Pt);
  ctx.beginPath();
  for (const [i, q] of p.entries()) {
    if (i) ctx.lineTo(X(q[0]), Y(q[1]));
    else ctx.moveTo(X(q[0]), Y(q[1]));
  }
  ctx.closePath();
  ctx.fillStyle = C.stBg;
  ctx.strokeStyle = C.st;
  ctx.lineWidth = 1.1;
  if (!fast) {
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  arbor(c, C, w, a, PH.fly.p);
  c.hit({ id: 'fly', name: '風切り', sub: '空気の抵抗で打つ速さを保つ・1 打ちで 64 回転' }, { c: w.c, r: 6.5 });
}
/** 表輪列（筒かな・日の裏車・筒車）と持ち上げのピン。前板の前にあるので線だけで重ねる */
export function drawMotion(c: Fit, f: Snap, C: Colors): void {
  const { ctx, X, Y, s } = c,
    hand = Math.PI / 2 - TAU * ((minutesOf(f) % 60) / 60);
  ctx.save();
  for (const id of ['hw', 'mw', 'cannon']) {
    const w = W[id],
      ang = id === 'cannon' ? hand : id === 'mw' ? -hand * (12 / 36) : hand / 12;
    gearPath(ctx, X, Y, w.c[0], w.c[1], w.r, w.z ?? 1, ang + PH[id].w, w.m ?? 0.3);
    ctx.strokeStyle = C.mw;
    ctx.lineWidth = 1;
    ctx.setLineDash(id === 'hw' ? [3, 2] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    if (w.pin) {
      const pm = w.pin.m;
      gearPath(ctx, X, Y, w.c[0], w.c[1], (w.pin.z * pm) / 2, w.pin.z, ang, pm);
      ctx.fillStyle = C.mw;
      ctx.fill();
    }
  }
  ctx.beginPath();
  circ(ctx, X, Y, s, 0, 0, 4.6);
  ctx.strokeStyle = C.mw;
  ctx.lineWidth = 1;
  ctx.stroke();
  for (const off of [0, Math.PI]) pinDot(c, C, at([0, 0], SK.cPin.R, hand + SK.cPin.off + off), SK.cPin.r, C.mw);
  ctx.restore();
  c.hit({ id: 'mw', name: '日の裏車', sub: `36 歯・かな 10・1 回転 3 時間` }, { c: W.mw.c, r: W.mw.r });
  c.hit(
    { id: 'cannon', name: '筒かな', sub: '分針の軸・ピン 2 本で 30 分ごとに持ち上げレバーを押し上げる' },
    { c: [0, 0], r: 2.5 },
  );
  for (const off of [0, Math.PI])
    c.hit(
      { id: 'cannon', name: '筒かなのピン', sub: '持ち上げレバーの先を押し上げ、正時と 30 分に外れる' },
      { c: at([0, 0], SK.cPin.R, hand + SK.cPin.off + off), r: 1.4 },
    );
  c.hit({ id: 'hw', name: '筒車', sub: '時針の軸・40 歯・12 時間で 1 回転' }, { c: [0, 0], r: W.hw.r });
}
