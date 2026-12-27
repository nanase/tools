/** 変速機のページの図: 遠心クラッチのシューと、その拡大図（シューの開きとドラム） */

import { type Colors, cfLabel, type Fit, fmt, type St, subOf, TAU, type Trace, text, type View } from './fig';
import { clamp, type Snap } from './model';
import { circle, edge, lit, type Mats, motion, polyP, type Rgb, sheen, slab } from './solid';

type G = CanvasRenderingContext2D;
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
/** 引きばね。p から q へ n 巻き */
function coil(ctx: G, p: readonly number[], q: readonly number[], w: number, lw: number, M: Mats): void {
  const dx = q[0] - p[0],
    dy = q[1] - p[1],
    L = Math.hypot(dx, dy) || 1,
    ux = dx / L,
    uy = dy / L,
    n = 7;
  const run = (off: number) => {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(p[0] + dx * 0.14, p[1] + dy * 0.14);
    for (let i = 0; i < n; i++) {
      const u = 0.18 + (0.64 * i) / (n - 1);
      ctx.moveTo(p[0] + dx * u - uy * w - ux * off, p[1] + dy * u + ux * w - uy * off);
      ctx.lineTo(p[0] + dx * u + uy * w + ux * off, p[1] + dy * u - ux * w + uy * off);
    }
    ctx.moveTo(p[0] + dx * 0.86, p[1] + dy * 0.86);
    ctx.lineTo(q[0], q[1]);
  };
  ctx.lineCap = 'round';
  run(lw * 0.5);
  ctx.strokeStyle = edge(M.spin);
  ctx.lineWidth = lw * 1.7;
  ctx.stroke();
  ctx.strokeStyle = lit(M.spin, 1.12);
  ctx.lineWidth = lw * 0.85;
  ctx.stroke();
  ctx.lineCap = 'butt';
}
/** シュー 3 個・ばね・支点のピン。(cx, cy) は中心 [px]、k は倍率 */
export function shoes3(
  ctx: G,
  cx: number,
  cy: number,
  k: number,
  ph: number,
  rpm: number,
  col: Rgb,
  M: Mats,
  d: number,
): void {
  const sw = shoeSw(rpm),
    q = (p: [number, number]): [number, number] => [cx + k * p[0], cy + k * p[1]],
    N = 14;
  for (let i = 0; i < 3; i++) {
    const t0 = ph + (i * TAU) / 3,
      line = (r: number) => Array.from({ length: N + 1 }, (_, j) => q(shoePt(t0, sw, r, (j / N) * 1.55))),
      out = line(46.3),
      mid = line(44.2),
      inn = line(38.2);
    const ring = (a: [number, number][], b: [number, number][]) => () => {
      ctx.beginPath();
      for (const v of a) ctx.lineTo(...v);
      for (const v of [...b].reverse()) ctx.lineTo(...v);
      ctx.closePath();
    };
    slab(ctx, ring(out, inn), d, edge(col), sheen(ctx, cx, cy, 46 * k, col, 0.92));
    ring(out, mid)();
    ctx.fillStyle = lit(M.fric, 1);
    ctx.fill();
    coil(
      ctx,
      q(shoePt(t0, sw, 41, 1.36)),
      [cx + k * SHOE_RP * Math.cos(t0 + TAU / 3), cy + k * SHOE_RP * Math.sin(t0 + TAU / 3)],
      k * 1.7,
      Math.max(0.8, k * 0.55),
      M,
    );
  }
  for (let i = 0; i < 3; i++) {
    const t0 = ph + (i * TAU) / 3,
      e = q(shoePt(t0, sw, 41, 1.36));
    circle(ctx, e[0], e[1], k * 1.5);
    ctx.fillStyle = lit(M.pin, 0.9);
    ctx.fill();
    const x = cx + k * SHOE_RP * Math.cos(t0),
      y = cy + k * SHOE_RP * Math.sin(t0);
    slab(ctx, () => circle(ctx, x, y, k * 2.7), d * 0.5, edge(M.spin), lit(M.pin, 0.9));
  }
}

/** シュー 3 個の形。floor [px] より下は切り落とす */
export function shoesP(cx: number, cy: number, k: number, ph: number, rpm: number, floor = Infinity): Trace[] {
  const sw = shoeSw(rpm);
  return [0, 1, 2].map((i) => {
    const line = (r: number) =>
      Array.from({ length: 15 }, (_, j): [number, number] => {
        const [x, y] = shoePt(ph + (i * TAU) / 3, sw, r, (j / 14) * 1.55);
        return [cx + k * x, cy + k * y];
      });
    const all = [...line(46.3), ...line(38.2).reverse()];
    return polyP(
      all.flatMap(([x, y], j) => {
        const [x1, y1] = all[(j + 1) % all.length],
          kept: [number, number][] = y <= floor ? [[x, y]] : [];
        if (y <= floor !== y1 <= floor) kept.push([x + ((x1 - x) * (floor - y)) / (y1 - y), floor]);
        return kept;
      }),
    );
  });
}

export function drawCut(c: Fit, f: Snap, prev: Snap | null, C: Colors, o: View, M: Mats, now: number): void {
  const { ctx, X, Y, hit } = c,
    bx = X(-300),
    by = Y(-72),
    bw = X(-118) - bx,
    bh = Y(54) - by;
  /* 上に状態と値の 2 行、下に凡例の 1 行を取り、ドラムの上半分をその間に収める。文字が図に重ならないようにするため */
  const top = 39,
    foot = 20;
  /* 横にしたスマートフォンの全画面など、図が低くてドラムの高さが 16 px も残らないときは出さない */
  if (bh < top + foot + 16) return;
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
  /* 拡大図の下になる部品を隠す */
  hit('', '', (g) => g.rect(bx, by, bw, bh));
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx + 1, by + 1, bw - 2, bh - foot);
  ctx.clip();
  const k = Math.min(bh - top - foot, bw * 0.45) / 54.5,
    cx = bx + bw * 0.5,
    cy = by + bh - foot,
    PW = o.path !== false,
    cfl = cfLabel(f),
    on = cfl.startsWith('接触'),
    slip = cfl === '接触（滑走）',
    bl = o.blur !== false;
  /* 触れていても、先の多板クラッチが切れて力が通らない間は、ほかの図と同じく空転の色にする */
  const load = on && Math.abs(f.Tcf) > 0.25;
  const dSt: St = f.drpm > 5 ? (load && PW ? 'pow' : 'spin') : 'stop',
    sSt: St = load && PW ? 'pow' : f.rpm > 5 ? 'spin' : 'stop',
    dc = M[dSt];
  /** 円環の上半分（図の下の端で切れる） */
  const half =
    (r: number, r0: number): Trace =>
    (g) => {
      g.moveTo(cx - r, cy);
      g.arc(cx, cy, r, Math.PI, TAU);
      g.arc(cx, cy, r0, TAU, Math.PI, true);
      g.closePath();
    };
  /* ドラムの底と縁。外の歯のような出っぱりはドラムの回転のマーク */
  circle(ctx, cx, cy, k * 48);
  ctx.fillStyle = lit(dc, M.dark ? 0.26 : 0.5);
  ctx.fill();
  const rel = f.ang.d - f.ang.e,
    drel = prev ? f.ang.d - prev.ang.d - (f.ang.e - prev.ang.e) : 0;
  motion(
    ctx,
    rel,
    drel,
    TAU / 12,
    now,
    bl,
    (ph) => {
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = ph + (i * TAU) / 12;
        for (const [r, u] of [
          [50, -0.05],
          [54.5, -0.035],
          [54.5, 0.035],
          [50, 0.05],
        ])
          ctx.lineTo(cx + k * r * Math.cos(a + u), cy + k * r * Math.sin(a + u));
        ctx.closePath();
        ctx.moveTo(cx + k * 50 * Math.cos(a + 0.5), cy + k * 50 * Math.sin(a + 0.5));
      }
      ctx.fillStyle = lit(dc, 0.72);
      ctx.fill();
    },
    () => {
      ctx.globalAlpha = 0.4;
      circle(ctx, cx, cy, k * 54, k * 50);
      ctx.fillStyle = lit(dc, 0.72);
      ctx.fill('evenodd');
      ctx.globalAlpha = 1;
    },
  );
  slab(ctx, () => circle(ctx, cx, cy, k * 51, k * 47.2), 4, edge(dc), sheen(ctx, cx, cy, 50 * k, dc, 0.98), 'evenodd');
  hit('遠心クラッチのドラム', subOf(dSt, f.drpm), half(k * 51, k * 47.2));
  shoes3(ctx, cx, cy, k, -Math.PI * 0.95, f.rpm, M[sSt], M, 5);
  if (slip) {
    /* 滑走: 触れている面に斜線 */
    ctx.save();
    circle(ctx, cx, cy, k * 49, k * 44.6);
    ctx.clip('evenodd');
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = C.slip;
    ctx.fillRect(bx, by, bw, bh);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = C.slip;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let a = 0; a < TAU; a += 0.075) {
      ctx.moveTo(cx + k * 44 * Math.cos(a), cy + k * 44 * Math.sin(a));
      ctx.lineTo(cx + k * 50 * Math.cos(a + 0.09), cy + k * 50 * Math.sin(a + 0.09));
    }
    ctx.stroke();
    ctx.restore();
  }
  hit('クラッチシュー（3 個）', `${cfl}・遠心力で外へ開く`, ...shoesP(cx, cy, k, -Math.PI * 0.95, f.rpm, cy));
  const eCol = M[f.rpm > 5 ? 'spin' : 'stop'];
  slab(ctx, () => circle(ctx, cx, cy, k * 16), 5, edge(eCol), sheen(ctx, cx, cy, 16 * k, eCol));
  slab(ctx, () => circle(ctx, cx, cy, k * 9), 3, edge(eCol), sheen(ctx, cx, cy, 9 * k, eCol, 1.04));
  hit('クランク軸（エンジンの力の入口）', `${fmt(f.rpm)} rpm`, half(k * 16, 0));
  const ta = -Math.PI * 0.95 + TAU / 3 + 0.35,
    ux = Math.cos(ta),
    uy = Math.sin(ta),
    ax = cx + k * 43 * ux,
    ay = cy + k * 43 * uy,
    fc = Math.min(1.7, (f.rpm / 2000) ** 2);
  const arrow = (x: number, y: number, len: number, col: string) => {
    const ex = x + ux * len,
      ey = y + uy * len,
      sg = Math.sign(len);
    const run = () => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ex + ux * sg * 8, ey + uy * sg * 8);
      ctx.lineTo(ex - uy * 5, ey + ux * 5);
      ctx.lineTo(ex + uy * 5, ey - ux * 5);
      ctx.closePath();
    };
    ctx.strokeStyle = C.screen;
    ctx.lineWidth = 6;
    run();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle = col;
    ctx.lineWidth = 3;
    run();
    ctx.fill();
  };
  /* 触れ始める 2,000 rpm で、遠心力がばねの力と同じ長さになる */
  const al = 12 * Math.min(1, bh / 150);
  arrow(ax - uy * 6, ay + ux * 6, al * fc, C.ch1);
  arrow(ax + uy * 7, ay - ux * 7, -al, C.ch2);
  ctx.restore();
  const T = { C, halo: true } as const,
    C2 = { ...C, halo: C.screen };
  text(ctx, cfl, bx + 8, by + 14, { ...T, C: C2, size: 13, w: 700, col: load ? C.pow : C.ink });
  const gap = Math.max(0, 47 - (41.6 + 5.4 * clamp((f.rpm - 1500) / 500, 0, 1)));
  text(
    ctx,
    on ? (slip ? `差 ${fmt(f.rpm - f.drpm)} rpm` : '差 0 rpm') : `すき間 ${gap.toFixed(1)} mm`,
    bx + 8,
    by + 31,
    { ...T, C: C2, size: 12, mono: true, col: C.ink2 },
  );
  const lx = bx + 8,
    ly = by + bh - 10;
  for (const [i, [n, col]] of [['遠心力', C.ch1] as const, ['ばね', C.ch2] as const].entries()) {
    ctx.fillStyle = col;
    const x = lx + i * 66;
    ctx.fillRect(x, ly - 1, 12, 3);
    text(ctx, n, x + 16, ly, { ...T, C: C2, size: 11, col: C.ink2 });
  }
}
