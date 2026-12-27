/** 景色の上の文字と吹き出しの場所。つまみ・塔・経路・ほかの文字に重ならない所を探す */
import { clamp } from '@lib/num/clamp';
import type { Pt } from './geometry';
import { lerp } from './mix';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** つまみ・設定の欄など、決して重ねないもの */
  hard?: boolean;
}

/** 2 つの矩形の重なりの幅と高さ [px]。離れていれば負 */
const overlap = (a: Box, b: Box): readonly [number, number] => [
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y),
];

/** ラベルの高さ [px] */
const TAG_H = 14;

export interface Space {
  w: number;
  ground: number;
  /** ラベルと吹き出しを置ける上の端 [px] */
  tagTop: number;
  bubbleTop: number;
  /** 横 x の地面の高さ [px] */
  land: (x: number) => number;
  /** 吹き出しの範囲が、ビルに重なる数 */
  buildings: (b: Box) => number;
}

/** 吹き出しの大きさ [px] */
export const BUBBLE_W = 116,
  BUBBLE_H = 46;

/** 吹き出し 1 つの、今の場所と行き先 */
interface BubbleAt {
  /** 指す所からのずれ */
  dx: number;
  dy: number;
  x: number;
  y: number;
}
export interface BubbleWish {
  tip: Pt;
  /** 指す所との間 [px] */
  gap: number;
  /** 横にずれるのを嫌う強さ */
  stay: number;
  /** 地面の近くのビルを避ける */
  avoid: boolean;
  /** 動きを減らす設定。なめらかに移さない */
  still: boolean;
}

export class Places {
  readonly boxes: Box[] = [];
  /** 経路の上の点と、その濃さ（x・y・濃さの並び） */
  private readonly rays: number[] = [];
  private readonly tags = new Map<string, number>();
  private readonly bubbles = new Map<string, BubbleAt>();

  clear(): void {
    this.boxes.length = 0;
    this.rays.length = 0;
  }
  add(...b: readonly Box[]): void {
    this.boxes.push(...b);
  }
  hit(b: Box): boolean {
    return this.boxes.some((a) => {
      const [w, h] = overlap(a, b);
      return w > 0 && h > 0;
    });
  }

  addRay(pts: readonly Pt[], alpha: number): void {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i],
        n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8);
      for (let j = 0; j <= n; j++) this.rays.push(lerp(a.x, b.x, j / n), lerp(a.y, b.y, j / n), alpha);
    }
  }
  /** 矩形を通る経路の濃さの合計。pad は矩形を広げる量 */
  private crossed(b: Box, pad: number): { count: number; weight: number } {
    const { rays } = this;
    let count = 0,
      weight = 0;
    for (let i = 0; i < rays.length; i += 3)
      if (
        rays[i] > b.x - pad &&
        rays[i] < b.x + b.w + pad &&
        rays[i + 1] > b.y - pad &&
        rays[i + 1] < b.y + b.h + pad
      ) {
        count++;
        weight += rays[i + 2];
      }
    return { count, weight };
  }

  /** 幅 w のラベルを、点 (x, y) の近くに置く。前の位置が使えるうちは動かさない。置けなければ null */
  tag(id: string, w: number, x: number, y: number, s: Space): Pt | null {
    const side = w / 2,
      shifts = [
        [0, 0],
        [0, -14],
        [side + 12, 4],
        [-side - 12, 4],
        [side + 12, -12],
        [-side - 12, -12],
        [0, -28],
        [side + 26, 18],
        [-side - 26, 18],
        [0, -44],
        [side + 30, -30],
        [-side - 30, -30],
      ];
    let best: { cost: number; i: number; b: Box; at: Pt } | null = null;
    shifts.forEach(([dx, dy], i) => {
      const cx = clamp(x + dx, side + 2, s.w - side - 2),
        b: Box = { x: cx - side, y: y + dy - 11, w, h: TAG_H };
      if (b.y < s.tagTop || b.y > s.ground - 16 || this.hit(b)) return;
      const cost = i * 0.6 - (this.tags.get(id) === i ? 3 : 0) + this.crossed(b, 2).count * 4;
      if (!best || cost < best.cost) best = { cost, i, b, at: { x: cx, y: y + dy } };
    });
    const found = best as { i: number; b: Box; at: Pt } | null;
    if (!found) return null;
    this.tags.set(id, found.i);
    this.add(found.b);
    return found.at;
  }

  /** 塔の先 tip の近くの、局の名前のラベル（左端の x と、文字の線の y）。重ねるしかないときも、重なりの最も少ない位置に置く */
  name(w: number, tip: Pt, away: number, s: Space): Pt {
    const shifts = [
      [1, 0],
      [-1, 0],
      [1, -15],
      [-1, -15],
      [1, 17],
      [-1, 17],
      [0, -22],
      [1, -32],
      [-1, -32],
      [0, -40],
      [1, 33],
      [-1, 33],
      [2, 2],
      [-2, 2],
      [1, 48],
      [-1, 48],
    ];
    let cost = Number.POSITIVE_INFINITY,
      at: Box = { x: 0, y: 0, w: w + 4, h: TAG_H };
    for (const [dx, dy] of shifts) {
      const x = clamp(dx ? tip.x + dx * 13 - (dx < 0 ? w : 0) : tip.x - w / 2, 4, s.w - w - 4),
        b: Box = { x: x - 2, y: tip.y + dy + 1, w: w + 4, h: TAG_H, hard: true };
      let k = Math.abs(dy) * 0.02 + (dx * away > 0 ? 0.1 : 0);
      for (const o of this.boxes) {
        const [ow, oh] = overlap(b, o);
        if (ow > 0 && oh > 0) k += o.hard ? 60 : 1 + ow * oh * 0.01;
      }
      if (b.y + TAG_H > s.ground) k += 3;
      if (b.y < 3) k += 60;
      if (k < cost) {
        cost = k;
        at = b;
      }
    }
    this.add(at);
    return { x: at.x + 2, y: at.y + 11 };
  }

  /** 吹き出しを、指す所の近くの空いた所に置き、そこへなめらかに移す */
  bubble(id: string, o: BubbleWish, s: Space): Pt {
    const w = BUBBLE_W,
      h = BUBBLE_H,
      { tip } = o;
    const spot = (dx: number, dy: number): Box => ({
      x: clamp(tip.x - w / 2 + dx, 5, s.w - w - 5),
      y: clamp(tip.y - h - o.gap + dy, s.bubbleTop, s.ground - h - 30),
      w,
      h,
    });
    const cost = (dx: number, dy: number) => {
      const b = spot(dx, dy),
        { x, y } = b;
      let k = Math.abs(x + w / 2 - tip.x) * o.stay + Math.abs(y + h + o.gap - tip.y) * 0.08;
      for (const a of this.boxes) {
        const [ow, oh] = overlap(b, a);
        if (ow > -3 && oh > -3) k += a.hard ? 400 : 30 + Math.max(0, ow * oh) * 0.05;
      }
      k += this.crossed(b, 0).weight * 0.8;
      if (s.ground - s.land(x + w / 2) < y + h) k += 4;
      if (o.avoid && y + h > s.ground - 90) k += s.buildings(b) * 6;
      return k;
    };
    let best = Number.POSITIVE_INFINITY,
      bx = 0,
      by = 0;
    for (let i = -8; i <= 8; i++)
      for (let j = -6; j <= 8; j++) {
        const k = cost(i * 29, j * 15);
        if (k < best) {
          best = k;
          bx = i * 29;
          by = j * 15;
        }
      }
    let q = this.bubbles.get(id);
    const fresh = !q;
    if (!q) {
      q = { dx: bx, dy: by, x: 0, y: 0 };
      this.bubbles.set(id, q);
    } else if (cost(q.dx, q.dy) > best + 5) {
      q.dx = bx;
      q.dy = by;
    }
    const to = spot(q.dx, q.dy),
      ease = fresh || o.still ? 1 : 0.22;
    q.x += (to.x - q.x) * ease;
    q.y += (to.y - q.y) * ease;
    this.add({ ...to, hard: true });
    return { x: q.x, y: q.y };
  }
}
