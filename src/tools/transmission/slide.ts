/**
 * 変速機のページの図: 歯車の横の動きだけを取り出した簡略図。2 本の軸と 8 枚の歯車を真横から見た長方形で描き、
 * フォークに押された M2・C3 が滑って、ドグが隣の歯車の穴に入るまでを見せる。
 * 横は縦よりも大きく伸ばし、数 mm の動きを見分けられるようにする
 */

import { type AddHit, type Colors, fmt, stName, subOf, TAU, text } from './fig';
import { CNT, DOG_L, dogR, GAP, type GearDef, gearName, gearStates, kindName, MAIN, rpmOf, slideOf } from './gears';
import type { Snap } from './model';
import { lit, type Mats, type Rgb, ringP } from './solid';

/** 図に入れる範囲。上はメインシャフトの歯車とフォーク、下はカウンターシャフトの歯車とフォーク */
const X0 = 26,
  X1 = 92,
  TOP = -31,
  BOTTOM = GAP + 38;
/** 軸の半径とブッシュの厚み */
const RS = 3.4,
  BUSH = 1.7;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export function drawSlide(
  ctx: CanvasRenderingContext2D,
  b: Box,
  f: Snap,
  C: Colors,
  M: Mats,
  path: boolean,
  hit: AddHit,
): void {
  const sx = b.w / (X1 - X0),
    s = b.h / (BOTTOM - TOP),
    X = (x: number) => b.x + sx * (x - X0),
    Y = (y: number) => b.y + s * (y - TOP),
    gs = gearStates(f, path);
  /** 長方形を塗り、縁を引く */
  const block = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fill: string | CanvasGradient,
    line?: string,
    r = 0,
  ) => {
    ctx.beginPath();
    ctx.roundRect(X(x0), Math.min(Y(y0), Y(y1)), sx * (x1 - x0), s * Math.abs(y1 - y0), r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (!line) return;
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  const area = (x0: number, y0: number, x1: number, y1: number) => (g: CanvasRenderingContext2D) =>
    g.rect(X(x0), Math.min(Y(y0), Y(y1)), sx * (x1 - x0), s * Math.abs(y1 - y0));
  /** 上下で明るさの違う面 */
  const face = (y: number, r: number, col: Rgb) => {
    const g = ctx.createLinearGradient(0, Y(y - r), 0, Y(y + r));
    g.addColorStop(0, lit(col, 1.08));
    g.addColorStop(1, lit(col, 0.84));
    return g;
  };
  const rows = [
    { y: 0, out: -1, list: MAIN, st: gs.m, rpm: f.mrpm, name: 'メインシャフト', short: 'メイン' },
    { y: GAP, out: 1, list: CNT, st: gs.c, rpm: f.crpm, name: 'カウンターシャフト', short: 'カウンター' },
  ];
  for (const row of rows) {
    const { y, list } = row,
      col = M[row.st];
    text(ctx, row.short, b.x - 9, Y(y), { size: 11, align: 'right', col: C.ink3, C });
    block(X0, y - RS, X1, y + RS, face(y, RS, col), lit(col, 0.42));
    hit(row.name, subOf(row.st, row.rpm), area(X0, y - RS, X1, y + RS));
    const at = (g: GearDef) => g.x.map((x) => x + slideOf(f, g.k));
    for (const g of list) {
      const [x0, x1] = at(g),
        st = gs.of(g.k),
        gc = M[st],
        edge = lit(gc, 0.42),
        ra = g.r - 0.3;
      block(x0, y - ra, x1, y + ra, face(y, ra, gc), edge, 1.5);
      /* 歯のある縁 */
      for (const sg of [-1, 1]) block(x0, y + sg * (ra - 2.6), x1, y + sg * (ra - 1.9), lit(gc, 0.6));
      const sub = `${kindName(g)}・${stName(st)}・${fmt(Math.abs(rpmOf(f, g.k)))} rpm`;
      if (g.kind === 'free') {
        /* 空転する歯車は、ブッシュをはさんで軸に載る。軸を歯車の手前に通して見せる */
        block(x0, y - RS - BUSH, x1, y + RS + BUSH, lit(M.fric, 1));
        block(x0 - 0.2, y - RS, x1 + 0.2, y + RS, face(y, RS, col), lit(col, 0.42));
      }
      hit(gearName(g), sub, area(x0, y - ra, x1, y + ra));
      if (g.kind === 'free') hit(row.name, subOf(row.st, row.rpm), area(x0, y - RS, x1, y + RS));
    }
    /* ドグの穴。滑る歯車のある側に開ける */
    const sl = list.find((g) => g.kind === 'slide');
    if (!sl) continue;
    const r = dogR(sl),
      [sx0, sx1] = at(sl),
      i = list.indexOf(sl);
    for (const [g, sg] of [
      [list[i - 1], 1],
      [list[i + 1], -1],
    ] as const) {
      if (g.kind !== 'free') continue;
      const xe = sg > 0 ? g.x[1] : g.x[0];
      for (const u of [-1, 1])
        block(
          Math.min(xe, xe - sg * 4),
          y + u * r - 3,
          Math.max(xe, xe - sg * 4),
          y + u * r + 3,
          lit(M[gs.of(g.k)], 0.26),
        );
    }
    const gc = M[gs.of(sl.k)],
      dogs = [-1, 1].flatMap((u) => [
        [sx0 - DOG_L, y + u * r - 2.1, sx0, y + u * r + 2.1],
        [sx1, y + u * r - 2.1, sx1 + DOG_L, y + u * r + 2.1],
      ]) as [number, number, number, number][];
    for (const [a0, b0, a1, b1] of dogs) block(a0, b0, a1, b1, lit(gc, 1.12), lit(gc, 0.36));
    hit(
      gearName(sl),
      `${kindName(sl)}・${stName(gs.of(sl.k))}・${fmt(Math.abs(rpmOf(f, sl.k)))} rpm`,
      ...dogs.map((d) => area(...d)),
    );
    /* 位置が合わず、ドグが相手の面で滑っている間の斜線 */
    const to = sl.k === 'C3' ? [0, 1, -1][f.wait] : [0, 0, 0, 1, -1][f.wait];
    if (to) {
      const xc = to > 0 ? sx1 + DOG_L : sx0 - DOG_L;
      for (const u of [-1, 1]) {
        const px = X(xc) - 7,
          py = Y(y + u * r) - 6;
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, py, 14, 12);
        ctx.clip();
        ctx.fillStyle = C.surface;
        ctx.fill();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = C.slip;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = C.slip;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let k = -1; k < 4; k++) {
          ctx.moveTo(px + k * 5, py + 12);
          ctx.lineTo(px + k * 5 + 7, py);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    /* シフトフォーク: 歯車の外の溝に入り、先のピンがドラムの溝を通る */
    const xm = (sx0 + sx1) / 2,
      e = y + row.out * sl.r,
      py = Y(e) + row.out * 9,
      stem = (g: CanvasRenderingContext2D) => g.rect(X(xm) - 3, Math.min(Y(e), py), 6, Math.abs(py - Y(e)));
    block(xm - 2.2, e - row.out * 3.2, xm + 2.2, e + row.out * 2, lit(M.pin, 0.95), lit(M.pin, 0.6), 1);
    ctx.beginPath();
    stem(ctx);
    ctx.fillStyle = lit(M.pin, 0.95);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X(xm), py, 4, 0, TAU);
    ctx.fill();
    hit(
      `シフトフォーク（${sl.k} 用）`,
      'ドラムの溝に沿って動く',
      area(xm - 2.2, e - row.out * 3.2, xm + 2.2, e + row.out * 2),
      stem,
      ringP(X(xm), py, 4),
    );
  }
  /* 歯車の名前 */
  for (const { y, out, list } of rows)
    for (const g of list) {
      const st = gs.of(g.k),
        [r, gg, bb] = M[st],
        x = (g.x[0] + g.x[1]) / 2 + slideOf(f, g.k),
        /* 穴のある歯車は、穴の反対側へ寄せる */
        dx = g.kind !== 'free' ? 0 : g.k === 'M4' || g.k === 'C2' ? -1.6 : 1.6,
        /* 軸に固定の歯車と滑る歯車は軸を覆うので中央に、空転する歯車は軸より外の半分に置く */
        dy = g.kind === 'free' ? (out * (RS + BUSH + g.r - 2.6)) / 2 : 0;
      text(ctx, g.k, X(x + dx), Y(y + dy) + 0.5, {
        size: 11,
        w: 700,
        mono: true,
        halo: false,
        align: 'center',
        col: r * 0.3 + gg * 0.59 + bb * 0.11 > 125 ? '#15191c' : '#ffffff',
        C,
      });
    }
}
