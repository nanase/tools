/** 振り子時計の図: 正面図（板を外した機械に、文字盤の輪と針を重ねる） */

import { at, type Colors, circ, drawHL, type Fit, fitBox, minutesOf, text } from './fig';
import { drawAnchor, drawEsc, drawPendulum, hiddenLines } from './fig-escape';
import { drawFly, drawGong, drawMotion, strikeParts } from './fig-strike';
import { drawBarrel, drawWheel } from './fig-train';
import { BRASS, drawKey, mix, noShadow, shadow, turned } from './metal';
import { GEO, type Pt, type Snap, TAU, W } from './model';

/** 全体の範囲: 文字盤と振り子のおもりまで */
export const BOX = [-75, -103, 75, 75] as const;
/** 文字盤の輪の内と外の半径 [mm] */
export const RING = [60.5, 71] as const;
/** 分針の長さ [mm] */
export const HAND = 66;

export interface FrontOpt {
  box?: readonly number[];
  /** 全体を映しているとき。文字盤と針と振り角を出す。拡大している間は、部品を隠さないよう消す */
  full?: boolean;
  /** 部品の名前を引き出し線で出す（全体を映しているときだけ） */
  names?: boolean;
  /** 巻いている間は、香箱に巻き鍵を差す */
  wind?: { T: boolean; S: boolean };
  /** 隅の小さな全体図。値を渡すと、正面図で映している範囲をこの長方形で示す */
  lens?: readonly number[];
  /** 指している部品の id */
  hl?: string | null;
}
export function drawFront(cv: HTMLCanvasElement, f: Snap, C: Colors, o: FrontOpt = {}): void {
  const mini = !!o.lens,
    c = fitBox(cv, o.box ?? BOX, mini ? 4 : 8, mini ? 0 : f.gx),
    { ctx, X, Y, s } = c,
    full = o.full ?? true;
  /* ゴングは箱の裏板に留まり、地板の後ろにある。地板に隠れる所は、あとで点線で重ねる */
  drawGong(c, f, C);
  drawPlate(c, C);
  drawWheel(c, f, W.cw, C);
  drawPendulum(c, f, C, full && !mini);
  for (const id of ['bar', 'sbar']) drawBarrel(c, f, W[id]);
  for (const id of ['wi', 'w2', 'w3', 'si', 'pw', 'lw', 'ww']) drawWheel(c, f, W[id], C);
  drawFly(c, f, C);
  drawEsc(c, f, C);
  hiddenLines(c, f, C);
  strikeParts(c, f, C);
  drawAnchor(c, f, C);
  drawMotion(c, f);
  drawGong(c, f, C, true);
  if (o.wind?.T) drawKey(c, W.bar.c, -f.nT * TAU);
  if (o.wind?.S) drawKey(c, W.sbar.c, -f.nS * TAU);
  if (full) drawDial(c, f, C);
  if (full && o.names) partNames(c, f, C);
  if (o.lens) {
    const [x0, y0, x1, y1] = o.lens;
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(X(x0), Y(y1), (x1 - x0) * s, (y1 - y0) * s);
  }
  drawHL(cv, ctx, o.hl, C);
}
/** 地板（裏板）。前板は外して描く */
function drawPlate(c: Fit, C: Colors): void {
  const { ctx, X, Y, s } = c,
    [x0, y0, x1, y1] = GEO.plate,
    [lo, hi] = C.dark ? ['#2b3035', '#4b535b'] : ['#b3b9bd', '#e6e9ea'],
    g = ctx.createLinearGradient(X(x0), Y(y1), X(x1), Y(y0));
  for (const [t, k] of [
    [0, 1],
    [0.3, 0.35],
    [0.5, 0.75],
    [0.72, 0.2],
    [1, 0.55],
  ])
    g.addColorStop(t, mix(lo, hi, k));
  ctx.beginPath();
  ctx.roundRect(X(x0), Y(y1), (x1 - x0) * s, (y1 - y0) * s, 9 * s);
  shadow(ctx, s, 7, 0.4);
  ctx.fillStyle = g;
  ctx.fill();
  noShadow(ctx);
  ctx.strokeStyle = C.dark ? '#6d7780' : '#7d868d';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/* ===== 文字盤の輪と針 ===== */
const INK = '#1b1a17';
function drawDial(c: Fit, f: Snap, C: Colors): void {
  const { ctx, X, Y, s } = c,
    [r0, r1] = RING,
    g = ctx.createLinearGradient(X(-60), Y(60), X(60), Y(-60));
  g.addColorStop(0, C.dark ? '#f4f1e6' : '#fffefa');
  g.addColorStop(1, C.dark ? '#cfcab9' : '#ebe7da');
  ctx.beginPath();
  circ(ctx, X, Y, s, 0, 0, r1);
  circ(ctx, X, Y, s, 0, 0, r0, true);
  shadow(ctx, s, 5, 0.38);
  ctx.fillStyle = g;
  ctx.fill('evenodd');
  noShadow(ctx);
  for (const r of RING) {
    ctx.beginPath();
    circ(ctx, X, Y, s, 0, 0, r);
    ctx.strokeStyle = turned(ctx, X(0), Y(0), BRASS);
    ctx.lineWidth = Math.max(1.5, 0.9 * s);
    ctx.stroke();
  }
  ctx.strokeStyle = INK;
  for (let k = 0; k < 60; k++) {
    const a = Math.PI / 2 - (k * TAU) / 60,
      p = at([0, 0], k % 5 ? 69 : 68.3, a),
      q = at([0, 0], 70, a);
    ctx.beginPath();
    ctx.moveTo(X(p[0]), Y(p[1]));
    ctx.lineTo(X(q[0]), Y(q[1]));
    ctx.lineWidth = k % 5 ? 0.9 : Math.max(1.4, 0.7 * s);
    ctx.stroke();
  }
  for (let h = 1; h <= 12; h++) {
    const p = at([0, 0], 64.6, Math.PI / 2 - (h * TAU) / 12);
    text(ctx, String(h), X(p[0]), Y(p[1]) + 0.2 * s, {
      size: 5.6 * s,
      w: 600,
      align: 'center',
      C,
      halo: false,
      col: INK,
    });
  }
  const mins = minutesOf(f);
  drawHand(c, ((mins % 720) / 720) * TAU, 43, 1.5, 3.4);
  drawHand(c, ((mins % 60) / 60) * TAU, HAND, 1.1, 2.3);
  ctx.beginPath();
  circ(ctx, X, Y, s, 0, 0, 2.6);
  ctx.fillStyle = turned(ctx, X(0), Y(0), BRASS);
  ctx.fill();
  ctx.strokeStyle = BRASS[3];
  ctx.lineWidth = 0.8;
  ctx.stroke();
}
/** 青焼きの針。a は 12 時から時計回りの角、L は長さ、w は幅、b はスペード形の先のふくらみ [mm] */
function drawHand(c: Fit, a: number, L: number, w: number, b: number): void {
  const { ctx, X, Y, s } = c;
  ctx.save();
  ctx.translate(X(0), Y(0));
  ctx.rotate(a - Math.PI / 2);
  const g = ctx.createLinearGradient(0, -2 * s, 0, 2 * s);
  g.addColorStop(0, '#6f93e2');
  g.addColorStop(0.5, '#27479b');
  g.addColorStop(1, '#142252');
  ctx.beginPath();
  ctx.moveTo(-9 * s, -w * 0.7 * s);
  ctx.lineTo(0, -w * 0.8 * s);
  ctx.lineTo((L - b * 3.2) * s, -w * 0.5 * s);
  ctx.quadraticCurveTo((L - b * 2.4) * s, -b * s, (L - b * 1.7) * s, -b * 0.9 * s);
  ctx.quadraticCurveTo((L - b) * s, -0.35 * s, L * s, 0);
  ctx.quadraticCurveTo((L - b) * s, 0.35 * s, (L - b * 1.7) * s, b * 0.9 * s);
  ctx.quadraticCurveTo((L - b * 2.4) * s, b * s, (L - b * 3.2) * s, w * 0.5 * s);
  ctx.lineTo(0, w * 0.8 * s);
  ctx.lineTo(-9 * s, w * 0.7 * s);
  ctx.closePath();
  shadow(ctx, s, 6, 0.45);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

/* ===== 部品の名前 ===== */
/** 引き出し線で、文字盤の外の左右に部品の名前を並べる */
function partNames(c: Fit, f: Snap, C: Colors): void {
  const { ctx, X, Y } = c;
  type L = [name: string, p: Pt];
  const right: L[] = [
      ['吊りばね', [0, 49]],
      ['アンクル', [7, 41.5]],
      ['がんぎ車', at(GEO.E, 10.6, 0.25)],
      ['3 番車', at(W.w3.c, 10, 0.2)],
      ['2 番車', at(W.w2.c, 15, 0.12)],
      ['筒車', at([0, 0], 5.6, -0.35)],
      ['中間車', at(W.wi.c, 10, 0)],
      ['香箱', at(W.bar.c, 17, 0.3)],
      ['ゴング', at(GEO.gongC, 51.6, 0.25)],
      ['振り子', [GEO.SUS[0] + Math.sin(f.th) * 130 + 21, -80]],
    ],
    left: L[] = [
      ['風切り', [W.fly.c[0] - 4.6, W.fly.c[1] + 0.4]],
      ['予告車', at(W.ww.c, 5, 3.35)],
      ['止めレバー', GEO.lock],
      ['止め車', at(W.lw.c, 6.6, 3.5)],
      ['ピン車', at(W.pw.c, 9, 3)],
      ['数取り車', at(W.cw.c, 16.2, 2.35)],
      ['中間車', at(W.si.c, 8.4, 3.3)],
      ['ハンマー', [-46.2, -20]],
      ['香箱', at(W.sbar.c, 17.2, 3.82)],
    ],
    GAP = 27;
  for (const [list, k] of [
    [right, 1],
    [left, -1],
  ] as const) {
    list.sort((a, b) => b[1][1] - a[1][1]);
    const n = list.length,
      ys = list.map((l) => Y(l[1][1])),
      ex = X(k * 73),
      lx = ex + k * 6;
    /* 重ならないように上から押し下げ、はみ出した分を下から戻す */
    ys[0] = Math.max(Y(64), ys[0] - (k < 0 ? 14 : 0));
    for (let i = 1; i < n; i++) ys[i] = Math.max(ys[i], ys[i - 1] + GAP);
    ys[n - 1] = Math.min(ys[n - 1], Y(-98));
    for (let i = n - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - GAP);
    for (const [i, [name, p]] of list.entries()) {
      ctx.beginPath();
      ctx.moveTo(lx - k * 2, ys[i]);
      ctx.lineTo(ex, ys[i]);
      ctx.lineTo(X(p[0]), Y(p[1]));
      ctx.strokeStyle = C.surface;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = C.ink2;
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(X(p[0]), Y(p[1]), 2.4, 0, TAU);
      ctx.fillStyle = C.ink;
      ctx.fill();
      text(ctx, name, lx + k * 2, ys[i], {
        w: 600,
        C,
        halo: false,
        col: C.dark ? '#e9ecee' : '#2a2e31',
        align: k > 0 ? 'left' : 'right',
      });
    }
  }
}
