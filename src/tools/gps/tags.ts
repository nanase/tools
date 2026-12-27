/** 衛星の番号のラベルを置く位置。ボタンや街灯・ほかのラベルと重ならない位置を選ぶ */
import type { Camera } from './camera';
import { add, cross, len, RE, scale, unit, type V3 } from './orbit';
import type { Star } from './world';

export interface Tag {
  i: number;
  /** 画面の座標（−1〜1）。時刻のシーンではラベルの中央、ほかでは下の辺の中央 */
  x: number;
  y: number;
  a: number;
  ms: number | null;
}
/** 画面の中の四角 [画素]。左・上・右・下 */
export type Box = readonly [number, number, number, number];

/** 街で使うラベルの、横の半分と高さ [CSS の画素] */
const HALF = 19,
  TALL = 22;
/** 衛星から見た、ラベルの下の辺の中央の位置 [CSS の画素]。空いている所を上から順に選ぶ */
const SIDES = [
  [0, 36],
  [0, -20],
  [58, 11],
  [-58, 11],
] as const;

export class Tags {
  list: Tag[] = [];
  /** ラベルを置ける範囲（画面の座標） */
  safe = { x0: -0.94, x1: 0.94, y0: -0.9, y1: 0.8 };
  /** 重ねた操作と表示 */
  avoid: readonly Box[] = [];
  private readonly side = new Map<number, { k: number; x: number; y: number }>();
  private readonly on = new Map<number, { s: number; x: number; y: number }>();
  private readonly ringAt = new Map<number, { a: number; x: number; y: number }>();

  constructor(private readonly cam: Camera) {}

  /** 街のラベルの下の辺の中央を (x, y) に置くと、何かに重なるか、画面から出るか */
  private bad(x: number, y: number, lamps: readonly Box[], px: number): boolean {
    const { cam } = this,
      over = (b: Box): boolean => x + HALF * px > b[0] && x - HALF * px < b[2] && y > b[1] && y - TALL * px < b[3];
    return (
      x < 24 * px ||
      x > cam.w - 24 * px ||
      y < 26 * px ||
      y > cam.h - 8 * px ||
      lamps.some(over) ||
      this.avoid.some(over) ||
      this.list.some((t) => {
        const X = ((t.x + 1) / 2) * cam.w,
          Y = ((1 - t.y) / 2) * cam.h;
        return Math.abs(X - x) < (2 * HALF + 2) * px && Math.abs(Y - y) < (TALL + 2) * px;
      })
    );
  }
  private put(i: number, x: number, y: number): void {
    this.list.push({ i, x: (2 * x) / this.cam.w - 1, y: 1 - (2 * y) / this.cam.h, a: 1, ms: null });
  }
  /** 街で見える衛星 c のそば。空いた所がなければ置かずに false を返す */
  sky(q: Star, c: V3, lamps: readonly Box[], px: number): boolean {
    const { cam } = this,
      X = ((c[0] + 1) / 2) * cam.w,
      Y = ((1 - c[1]) / 2) * cam.h,
      free = (k: number): boolean => !this.bad(X + SIDES[k][0] * px, Y + SIDES[k][1] * px, lamps, px),
      old = this.side.get(q.i),
      s = old ?? { k: 0, x: 0, y: 0 };
    if (!free(s.k)) {
      const k = SIDES.findIndex((_, j) => free(j));
      if (k < 0) {
        this.side.delete(q.i);
        return false;
      }
      s.k = k;
    }
    const [x, y] = SIDES[s.k];
    if (!old) [s.x, s.y] = [x, y];
    s.x += (x - s.x) * 0.18;
    s.y += (y - s.y) * 0.18;
    this.side.set(q.i, s);
    this.on.delete(q.i);
    this.put(q.i, X + s.x * px, Y + s.y * px);
    return true;
  }
  /** 衛星にラベルを置けないとき、受信機への線の上に置く。at は線の上の点の画面の位置で、見えない所は null */
  line(q: Star, at: (s: number) => readonly number[] | null, lamps: readonly Box[], px: number): void {
    const { cam } = this,
      N = 72,
      spot = (s: number): [number, number] | null => {
        const c = at(s);
        if (!c) return null;
        const x = ((c[0] + 1) / 2) * cam.w,
          y = ((1 - c[1]) / 2) * cam.h + (TALL / 2) * px;
        return this.bad(x, y, lamps, px) ? null : [x, y];
      },
      old = this.on.get(q.i);
    let s = old?.s ?? 0,
      p = old ? spot(s) : null;
    /* 前の所が使えても、衛星に近い所が空いたら少しずつ寄せる */
    if (p && s > 0) {
      const up = spot(Math.max(0, s - 1 / N));
      if (up) {
        s = Math.max(0, s - 1 / N);
        p = up;
      }
    }
    for (let k = 0; !p && k < N * 0.9; k++) {
      s = k / N;
      p = spot(s);
    }
    if (!p) {
      this.on.delete(q.i);
      return;
    }
    const o = old ?? { s, x: p[0], y: p[1] };
    o.s = s;
    o.x += (p[0] - o.x) * 0.25;
    o.y += (p[1] - o.y) * 0.25;
    this.on.set(q.i, o);
    this.put(q.i, o.x, o.y);
  }
  /** 地面の輪の上。ほかのラベルと受信機から離れ、前の位置の近くを選ぶ。r は輪の擬似距離 [m]、rx は受信機の画面の位置 */
  ring(q: Star, ms: number | null, r: number, rx: V3, sees: (p: V3) => boolean, px: number): void {
    const { cam, safe: b } = this,
      R0 = len(q.pos),
      cg = (R0 * R0 + RE * RE - r * r) / (2 * R0 * RE),
      n = unit(q.pos),
      x = unit(cross([0, 0, 1], n)),
      y = cross(n, x),
      sg = Math.sqrt(Math.max(0, 1 - cg * cg)),
      old = this.ringAt.get(q.i),
      asp = cam.w / cam.h,
      /* ラベルの大きさの半分 */
      covered = (c: V3): boolean => {
        const X = ((c[0] + 1) / 2) * cam.w,
          Y = ((1 - c[1]) / 2) * cam.h;
        return this.avoid.some(
          (q) => X > q[0] - 54 * px && X < q[2] + 54 * px && Y > q[1] - 16 * px && Y < q[3] + 16 * px,
        );
      };
    let best: V3 | null = null,
      top = 0.12,
      at = 0;
    if (Math.abs(cg) < 1)
      for (let k = 0; k < 90; k++) {
        const a = (k / 90) * 2 * Math.PI,
          p = scale(add(add(scale(n, cg), x, sg * Math.cos(a)), y, sg * Math.sin(a)), RE),
          c = cam.see(p);
        if (
          c[2] <= 0 ||
          c[0] < b.x0 ||
          c[0] > b.x1 ||
          c[1] < b.y0 ||
          c[1] > b.y1 ||
          covered(c) ||
          !sees(scale(p, 1.002))
        )
          continue;
        const far = (u: number, v: number): number => Math.hypot((c[0] - u) * asp * 0.45, c[1] - v),
          near = this.list.reduce((m, t) => Math.min(m, far(t.x, t.y)), 0.75),
          v = Math.min(near, 1.6 * far(rx[0], rx[1])) + (old && Math.cos(a - old.a) > 0.9 ? 0.16 : 0);
        if (v > top) {
          top = v;
          best = c;
          at = a;
        }
      }
    if (!best) {
      this.ringAt.delete(q.i);
      return;
    }
    const k = old ? 0.16 : 1,
      from = old ?? { x: best[0], y: best[1] },
      p = { a: at, x: from.x + (best[0] - from.x) * k, y: from.y + (best[1] - from.y) * k };
    this.ringAt.set(q.i, p);
    this.list.push({ i: q.i, x: p.x, y: p.y, a: 1, ms });
  }
  /** 時間の付いたラベル q を縦に図の中へ収め、操作や表示に重なっていたら、図の中に収まる向きのうち、最も近い位置へ移す */
  private clear(q: Tag, px: number): void {
    const { cam } = this,
      half = 50 * px,
      tall = (TALL + 2) * px,
      edge = 1 - (2 * (cam.h - 4 * px)) / cam.h;
    q.y = Math.max(edge, Math.min(1 - (2 * tall) / cam.h, q.y));
    for (const [l, t, r, b] of this.avoid) {
      const x = ((q.x + 1) / 2) * cam.w,
        y = ((1 - q.y) / 2) * cam.h;
      if (x + half <= l || x - half >= r || y <= t || y - tall >= b) continue;
      const to = [
          [r + half, y],
          [l - half, y],
          [x, t],
          [x, b + tall],
        ].filter(([u, v]) => u >= half && u <= cam.w - half && v >= tall && v <= cam.h - 4 * px),
        far = ([u, v]: number[]): number => Math.abs(u - x) + Math.abs(v - y),
        near = to.sort((a, c) => far(a) - far(c))[0];
      if (!near) continue;
      q.x = (2 * near[0]) / cam.w - 1;
      q.y = 1 - (2 * near[1]) / cam.h;
    }
  }
  /** 信号のシーンで重なったラベルを上下に離し、操作と表示に隠れるラベルは近い辺の外へ出す */
  part(px: number): void {
    const { cam, list: t } = this,
      cw = (2 * px) / cam.w,
      ch = (2 * px) / cam.h;
    for (let n = 0; n < 10; n++) {
      for (let a = 0; a < t.length; a++)
        for (let b = a + 1; b < t.length; b++) {
          const gap = 24 * ch - Math.abs(t[a].y - t[b].y);
          if (Math.abs(t[a].x - t[b].x) > 88 * cw || gap <= 0) continue;
          const s = t[a].y >= t[b].y ? 1 : -1;
          t[a].y += (s * gap) / 2;
          t[b].y -= (s * gap) / 2;
        }
      for (const q of t) this.clear(q, px);
    }
  }
}
