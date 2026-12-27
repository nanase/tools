/** 等高線の線分と、値を書く場所 */
import type { Grid } from './field-map';

/** 同じ値の線。segs は x1・y1・x2・y2 の並び [px] */
export interface Contour {
  /** 0 は A 局、1 は B 局 */
  station: 0 | 1;
  /** 値 [dBµV/m] */
  level: number;
  segs: number[];
}

/** 等高線の間隔と上限 [dB] */
const STEP = 10,
  TOP = 100;

/** 格子の 4 隅の値から、線分を求める（マーチングスクエア） */
export function contours(v: Float32Array, { step, w, h }: Grid, station: 0 | 1): Contour[] {
  const out: Contour[] = [];
  for (let level = 0; level <= TOP; level += STEP) {
    const segs: number[] = [];
    for (let j = 0; j < h - 1; j++)
      for (let k = 0; k < w - 1; k++) {
        const i = j * w + k,
          corner = [v[i], v[i + 1], v[i + w + 1], v[i + w]],
          p: number[] = [];
        for (let e = 0; e < 4; e++) {
          const a = corner[e],
            b = corner[(e + 1) & 3];
          if (a >= level === b >= level) continue;
          const u = (level - a) / (b - a);
          if (e === 0) p.push(k + u, j);
          else if (e === 1) p.push(k + 1, j + u);
          else if (e === 2) p.push(k + 1 - u, j + 1);
          else p.push(k, j + 1 - u);
        }
        for (let e = 0; e + 3 < p.length; e += 4)
          segs.push(p[e] * step, p[e + 1] * step, p[e + 2] * step, p[e + 3] * step);
      }
    if (segs.length) out.push({ station, level, segs });
  }
  return out;
}

export interface Label {
  station: 0 | 1;
  level: number;
  x: number;
  y: number;
  /** 受信する人の近くの線に付けた値 */
  near: boolean;
}

/** 値の文字が占める大きさ [px] */
export const LABEL_W = 24,
  LABEL_H = 14;
/** 人の近くとみなす、受信アンテナからの横の距離 [px] */
const NEAR_X = 130;

export interface LabelSpace {
  /** 絵の幅と、地面の線の y */
  w: number;
  ground: number;
  /** 受信アンテナの先 */
  tip: { x: number; y: number };
  /** 横 x の地面の y */
  landY: (x: number) => number;
  /** 文字の範囲（左上と大きさ）が、つまみ・ラベル・吹き出しと重なるか */
  blocked: (x: number, y: number, w: number, h: number) => boolean;
  /** 値を省く線（狭い画面で 2 局が出ているとき） */
  skip: (c: Contour) => boolean;
}

/**
 * 線ごとに値を 1 つ置く。受信アンテナのまわりを通る線は、地面に近くても人の近くに置く。ほかの線は絵の上寄りに置く。
 * 前の場所が使えるうちは動かさない
 */
export function placeLabels(lines: readonly Contour[], old: readonly Label[], s: LabelSpace): Label[] {
  const out: Label[] = [];
  const free = (x: number, y: number, clear: number) =>
    x > 16 &&
    x < s.w - 16 &&
    y > 12 &&
    y < s.landY(x) - clear &&
    !s.blocked(x - LABEL_W / 2, y - LABEL_H / 2, LABEL_W, LABEL_H) &&
    !out.some((u) => Math.abs(u.x - x) < LABEL_W + 3 && Math.abs(u.y - y) < LABEL_H + 2);
  /** cost のいちばん小さい、空いた所に置く */
  const put = (c: Contour, near: boolean, clear: number, cost: (x: number, y: number) => number): boolean => {
    let best = Number.POSITIVE_INFINITY,
      at: { x: number; y: number } | null = null;
    for (let i = 0; i < c.segs.length; i += 4) {
      const x = (c.segs[i] + c.segs[i + 2]) / 2,
        y = (c.segs[i + 1] + c.segs[i + 3]) / 2,
        k = cost(x, y);
      if (k >= best || !free(x, y, clear)) continue;
      best = k;
      at = { x, y };
    }
    if (!at) return false;
    out.push({ station: c.station, level: c.level, near, ...at });
    return true;
  };
  const prev = (c: Contour, near: boolean) =>
    old.find((v) => v.station === c.station && v.level === c.level && v.near === near);
  for (const c of lines) {
    if (s.skip(c)) continue;
    const o = prev(c, true);
    /* 地面に近い線は、文字が地面に半分かかっても置く */
    put(c, true, 1, (x, y) => {
      const dx = Math.abs(x - s.tip.x);
      if (dx > NEAR_X || Math.abs(y - s.tip.y) > 90) return Number.POSITIVE_INFINITY;
      return o ? Math.hypot(x - o.x, y - o.y) : dx + Math.abs(y - s.tip.y) * 0.5;
    });
  }
  for (const c of lines) {
    if (s.skip(c)) continue;
    const o = prev(c, false),
      midY = s.ground * (c.station ? 0.62 : 0.4),
      by = out.find((v) => v.near && v.station === c.station && v.level === c.level);
    put(c, false, 8, (x, y) => {
      /* 人の近くに置いた値と並べない */
      if (by && Math.hypot(x - by.x, y - by.y) < 180) return Number.POSITIVE_INFINITY;
      return o ? Math.hypot(x - o.x, y - o.y) : Math.abs(y - midY) + Math.abs(x - s.w * 0.55) * 0.03;
    });
  }
  return out;
}
