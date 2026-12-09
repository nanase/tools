/** 振り子時計の図: 正面図（板を外した機械）と文字盤 */

import { at, type Colors, circ, drawHL, fitBox, minutesOf, text } from './fig';
import { drawAnchor, drawEsc, drawPendulum, hiddenLines } from './fig-escape';
import { drawFly, drawGong, drawMotion, strikeParts } from './fig-strike';
import { drawBarrel, drawWheel } from './fig-train';
import { GEO, type Snap, TAU, W } from './model';

/* ===== 正面図 ===== */
/** 全体の範囲: 箱の裏板（ゴングと振り子のおもりまで） */
export const BOX = { full: [-68, -110, 72, 66] as const };
export interface FrontOpt {
  box?: readonly number[];
  /** 全体を映しているとき（札と振り角を出す） */
  full?: boolean;
  labels?: boolean;
  /** 表示中の範囲の枠（全体図） */
  lens?: readonly number[] | null;
  /** 指している部品の id */
  hl?: string | null;
  /** 台の揺れを図に出すか */
  shake?: boolean;
}
export function drawFront(cv: HTMLCanvasElement, f: Snap, C: Colors, o: FrontOpt = {}): void {
  const box = o.box ?? BOX.full,
    c = fitBox(cv, box, 6, o.shake === false ? 0 : f.gx),
    { ctx, X, Y, s } = c,
    full = o.full ?? true;
  /* 裏板の輪郭（板は外して描く） */
  const [px0, py0, px1, py1] = GEO.plate;
  /* 箱の裏板: ゴングの台はここに留まる（機械の地板より大きい） */
  {
    const [bx0, by0, bx1, by1] = GEO.caseBack;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(X(bx0), Y(by1), (bx1 - bx0) * s, (by1 - by0) * s, 8 * s);
    ctx.strokeStyle = C.line2;
    ctx.lineWidth = 1;
    ctx.setLineDash([10, 3, 2, 3]);
    ctx.stroke();
    ctx.restore();
    if (o.labels !== false && full)
      text(ctx, '箱の裏板', X(bx0 + 3), Y(by1 - 4), { size: 12, w: 600, C, align: 'left', col: C.ink3 });
  }
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(X(px0), Y(py1), (px1 - px0) * s, (py1 - py0) * s, 6 * s);
  ctx.fillStyle = C.screen;
  ctx.fill();
  ctx.strokeStyle = C.line2;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.restore();
  /* ゴングは機械の後ろ（箱の裏板）にある。板の上に描き、あとで部品の上から点線で重ねる */
  drawGong(c, f, C);
  drawWheel(c, f, W.cw, C);
  drawPendulum(c, f, C, full);
  for (const id of ['bar', 'sbar']) drawBarrel(c, f, W[id], C);
  for (const id of ['wi', 'w2', 'w3', 'si', 'pw', 'lw', 'ww']) drawWheel(c, f, W[id], C);
  drawFly(c, f, C);
  drawEsc(c, f, C);
  hiddenLines(c, f, C);
  strikeParts(c, f, C);
  drawAnchor(c, f, C);
  drawMotion(c, f, C);
  drawGong(c, f, C, true);
  if (o.labels !== false && full) {
    const lab = (str: string, x: number, y: number, al: CanvasTextAlign, col: string) =>
      text(ctx, str, X(x), Y(y), { size: 12, w: 600, C, align: al, col });
    lab('がんぎ車', GEO.E[0] + 15, GEO.E[1] + 9, 'left', C.go);
    lab('アンクル', GEO.P[0] + 6, GEO.P[1] + 5, 'left', C.ink2);
    lab('香箱', W.bar.c[0], W.bar.c[1] - 21.5, 'center', C.go);
    lab('香箱', W.sbar.c[0], W.sbar.c[1] - 21.5, 'center', C.st);
    lab('2 番車', W.w2.c[0] + 13, W.w2.c[1] - 13, 'left', C.go);
    lab('風切り', W.fly.c[0] - 8, W.fly.c[1] + 6, 'right', C.st);
    lab('数取り車', W.cw.c[0] - 4, W.cw.c[1] + W.cw.r + 4, 'center', C.st);
    lab('ハンマー', GEO.ham[0] - 2, GEO.ham[1] + 4, 'right', C.ink2);
    lab('ゴング', GEO.gongBase[0] - 6, GEO.gongBase[1], 'right', C.ink3);
    lab('振り子', GEO.SUS[0] + 26, -80, 'left', C.ink2);
  }
  if (o.lens) {
    const b = o.lens;
    ctx.save();
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(X(b[0]), Y(b[3]), (b[2] - b[0]) * s, (b[3] - b[1]) * s);
    ctx.restore();
  }
  drawHL(cv, ctx, o.hl, C);
}

/* ===== 文字盤 ===== */
export function drawDial(cv: HTMLCanvasElement, f: Snap, C: Colors, wind: { T: boolean; S: boolean }): void {
  const c = fitBox(cv, [-62, -62, 62, 62], 4),
    { ctx, X, Y, s } = c;
  ctx.beginPath();
  circ(ctx, X, Y, s, 0, 0, 58);
  ctx.fillStyle = C.surface;
  ctx.fill();
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  for (let k = 0; k < 60; k++) {
    const a = Math.PI / 2 - (k * TAU) / 60,
      r0 = k % 5 ? 52 : 49;
    ctx.beginPath();
    ctx.moveTo(X(r0 * Math.cos(a)), Y(r0 * Math.sin(a)));
    ctx.lineTo(X(54 * Math.cos(a)), Y(54 * Math.sin(a)));
    ctx.strokeStyle = k % 5 ? C.ink3 : C.ink;
    ctx.lineWidth = k % 5 ? 1 : 2;
    ctx.stroke();
  }
  for (let h = 1; h <= 12; h++) {
    const a = Math.PI / 2 - (h * TAU) / 12;
    text(ctx, String(h), X(41 * Math.cos(a)), Y(41 * Math.sin(a)), {
      size: Math.max(10, 8.5 * s),
      w: 600,
      align: 'center',
      C,
      halo: false,
    });
  }
  /* 巻き穴（4 時と 8 時のあたり） */
  for (const [id, key] of [
    ['bar', 'T'],
    ['sbar', 'S'],
  ] as const) {
    const p = W[id].c,
      on = wind[key];
    ctx.beginPath();
    circ(ctx, X, Y, s, p[0], p[1], 4.2);
    ctx.fillStyle = on ? C.hotBg : C.inset;
    ctx.fill();
    ctx.strokeStyle = on ? C.hot : C.line2;
    ctx.lineWidth = 1;
    ctx.stroke();
    const a = -(key === 'T' ? f.nT : f.nS) * TAU + Math.PI / 4;
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const q = at(p, 1.9, a + (k * TAU) / 4);
      if (k) ctx.lineTo(X(q[0]), Y(q[1]));
      else ctx.moveTo(X(q[0]), Y(q[1]));
    }
    ctx.closePath();
    ctx.fillStyle = C.ink2;
    ctx.fill();
  }
  const mins = minutesOf(f),
    ma = Math.PI / 2 - TAU * ((mins % 60) / 60),
    ha = Math.PI / 2 - TAU * ((mins % 720) / 720),
    hand = (a: number, L: number, w: number) => {
      ctx.beginPath();
      ctx.moveTo(X(-8 * Math.cos(a)), Y(-8 * Math.sin(a)));
      ctx.lineTo(X(L * Math.cos(a)), Y(L * Math.sin(a)));
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.stroke();
    };
  hand(ha, 30, Math.max(3, 3.2 * s));
  hand(ma, 46, Math.max(2, 2.2 * s));
  ctx.beginPath();
  circ(ctx, X, Y, s, 0, 0, 2.6);
  ctx.fillStyle = C.ink;
  ctx.fill();
}
