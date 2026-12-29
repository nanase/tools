/** 映像の割り付けと視点。2 台の映像を並べ、それぞれに小さな映像をもう 1 つ重ねる（DOM と WebGL に依存しない） */
import { clamp } from '@lib/num/clamp';
import type { V3 } from '@lib/street/car-geo';
import { G, type Run, type Shot } from './drive';
import type { P2 } from './ink';
import { type Mat, mul } from './matrix';

/** back 車の後ろから、seat 運転席から */
export type ViewId = 'back' | 'seat';
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** at を、向き turn・見下ろす角 tilt で dist [m] 離れた所から見る。fov は縦の画角の半分、bank は首をかしげる角 [rad] */
export interface Cam {
  turn: number;
  tilt: number;
  dist: number;
  at: V3;
  fov: number;
  bank: number;
}
/** ドラッグで足す向き */
export interface Drag {
  turn: number;
  tilt: number;
}

/** 2 台の映像の間 [px] */
const GAP = 2;
/** 1 台分の幅がこれより狭いと、小さい画面の寸法にする [px] */
export const NARROW = 500;

/** 2 台の映像の場所。stack なら上下に、ほかは左右に並べる */
export const panes = (w: number, h: number, stack: boolean): readonly Rect[] => {
  if (stack) {
    const half = (h - GAP) / 2;
    return [0, 1].map((i) => ({ x: 0, y: i * (half + GAP), w, h: half }));
  }
  const half = (w - GAP) / 2;
  return [0, 1].map((i) => ({ x: i * (half + GAP), y: 0, w: half, h }));
};
/** 小さな映像の場所。後ろから見るときは右下、運転席から見るときは空に重なる右上 */
export function inset(pane: Rect, view: ViewId): Rect {
  const narrow = pane.w < NARROW,
    seat = view === 'seat',
    w = narrow ? (seat ? 129 : 144) : 248,
    h = narrow ? (seat ? 86 : 94) : 162,
    d = narrow ? 8 : 12;
  return {
    x: pane.x + pane.w - w - d - (seat ? pane.w * 0.03 : 0),
    y: seat ? pane.y + d + (narrow ? 4 : 8) : pane.y + pane.h - h - d,
    w,
    h,
  };
}

/** 進む向き h の後ろから見る向き */
const behind = (h: number): number => Math.atan2(-Math.cos(h), -Math.sin(h));

/** 車が e [m] ずれたとき、映像の中でずらして見せる距離 [m]。大きくずれるほど視点も車を追い、1.3 m より端へは寄せない */
const drift = (e: number): number => (e < 0.6 ? e : 0.6 + 0.7 * (1 - Math.exp((0.6 - e) / 7)));

export function camOf(view: ViewId, run: Run, c: Shot, rect: Rect, drag: Drag): Cam {
  const cos = Math.cos(c.h),
    sin = Math.sin(c.h);
  if (view === 'seat') {
    /* 運転席は車の中央より右、高さ 1.17 m */
    const [ahead, right, up] = [0.1, 0.36, 1.17];
    return {
      turn: behind(c.h),
      tilt: 0.055,
      dist: 0.01,
      at: [c.x + ahead * cos - right * sin, c.y + ahead * sin + right * cos, up],
      fov: rect.w / rect.h > 1.5 ? 0.4 : 0.46,
      bank: c.roll,
    };
  }
  /* 車でなく車線の中央を追うので、車が左右へずれるのがそのまま見える */
  const { line } = run,
    h = [-2, 3, 8, 13].reduce((a, q) => a + line.at(c.s + q).h, 0) / 4,
    p = line.at(c.s + 1.5),
    narrow = rect.w < NARROW,
    out = c.e - Math.sign(c.e) * drift(Math.abs(c.e)),
    /* 右下の小さな映像に車が隠れないよう、車を左へ寄せる */
    side = out + (narrow ? 1.15 : 1.1),
    tall = rect.w / rect.h < 1.25;
  return {
    turn: behind(h) + drag.turn,
    tilt: Math.max(0.05, 0.215 + drag.tilt),
    dist: (tall ? 17 : 15.5) * Math.max(1, (0.95 * rect.h) / rect.w),
    at: [p.x - Math.sin(p.h) * side, p.y + Math.cos(p.h) * side, narrow ? 0.75 : 1.9],
    fov: 0.3,
    bank: 0,
  };
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 右・上・手前の向きと目の位置から、目を原点にする行列を作る */
export const lookAt = (x: V3, y: V3, z: V3, eye: V3): Mat =>
  new Float32Array([
    ...[0, 1, 2].flatMap((i) => [x[i], y[i], z[i], 0]),
    ...[-dot(x, eye), -dot(y, eye), -dot(z, eye), 1],
  ]);
/** 見える一番遠い距離 [m] */
const FAR = 2600;
export function lens(cam: Cam, rect: Rect): { eye: V3; vp: Mat } {
  const { turn, tilt, dist, at, fov, bank } = cam,
    [ct, st, s, c] = [Math.cos(tilt), Math.sin(tilt), Math.sin(turn), Math.cos(turn)],
    [cb, sb] = [Math.cos(bank), Math.sin(bank)],
    x: V3 = [c * cb - st * s * sb, -s * cb - st * c * sb, ct * sb],
    y: V3 = [-st * s * cb - c * sb, -st * c * cb + s * sb, ct * cb],
    z: V3 = [ct * s, ct * c, st],
    eye: V3 = [at[0] + z[0] * dist, at[1] + z[1] * dist, at[2] + z[2] * dist],
    near = Math.max(0.25, dist * 0.06),
    f = 1 / Math.tan(fov),
    proj = new Float32Array(16);
  proj[0] = (f * rect.h) / rect.w;
  proj[5] = f;
  proj[10] = (FAR + near) / (near - FAR);
  proj[11] = -1;
  proj[14] = (2 * FAR * near) / (near - FAR);
  return { eye, vp: mul(proj, lookAt(x, y, z, eye)) };
}
/** 立体の中の点の、映像の上での位置 [px]。視点の後ろなら null */
export type Project = (p: V3) => P2 | null;
export function projector(cam: Cam, rect: Rect): Project {
  const { vp: m } = lens(cam, rect);
  return (p) => {
    const row = (i: number): number => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i],
      w = row(3);
    if (w <= 0.1) return null;
    return { x: rect.x + ((1 + row(0) / w) / 2) * rect.w, y: rect.y + ((1 - row(1) / w) / 2) * rect.h };
  };
}

/* ---------- 遠心力の矢印 ---------- */
/** 矢印を出す遠心力の下限 [G] */
export const FEEBLE = 0.012;
/** 1 G あたりの矢印の長さ [m]。どの条件でも同じ長さで比べられるよう、映像に収まらないときだけ縮める */
const PER_G = 5.2;
/** 矢印の先と映像の端の間 [px] */
export const MARGIN = 12;
/** 車体の横から出る矢印の、道から見た位置。o は車の中央からの距離 [m] */
const beside = (c: Shot, o: number, rect: Rect): V3 => [
  c.x - Math.sin(c.h) * o,
  c.y + Math.cos(c.h) * o,
  rect.w < NARROW ? 1.05 : 0.75,
];
const inside = (p: P2 | null, { x, y, w, h }: Rect): boolean =>
  !!p && p.x >= x + MARGIN && p.x <= x + w - MARGIN && p.y >= y + MARGIN && p.y <= y + h - MARGIN;
/** 遠心力の矢印の根元と先。per は 1 G あたりの長さ [m] */
export function forceArrow(to: Project, c: Shot, rect: Rect, per: number): readonly [P2, P2] | null {
  const a = c.ay / G,
    side = -Math.sign(a) * 1.02;
  if (Math.abs(a) < FEEBLE) return null;
  const from = to(beside(c, side, rect)),
    tip = to(beside(c, side - a * per, rect));
  return from && tip && [from, tip];
}
/**
 * 1 G あたりの矢印の長さ [m]。2 台の走りのどの時刻でも、矢印の先が映像の端から MARGIN 以上離れるように縮める。
 * 2 台とも同じ値を使うので、矢印の長さで遠心力を比べられる
 */
export function arrowScale(runs: readonly Run[], rects: readonly Rect[], drag: Drag): number {
  let per = PER_G;
  runs.forEach((run, i) => {
    const rect = rects[i],
      /* 長い走りほど変化がゆるやかなので、間を空けて調べる */
      step = Math.max(2, Math.floor(run.shots.length / 500));
    for (let k = 0; k < run.shots.length; k += step) {
      const c = run.shots[k],
        to = projector(camOf('back', run, c, rect, drag), rect),
        fits = (q: number): boolean => inside(forceArrow(to, c, rect, q)?.[1] ?? null, rect);
      if (Math.abs(c.ay) / G < FEEBLE || !fits(0) || fits(per)) continue;
      let lo = 0,
        hi = per;
      for (let n = 0; n < 12; n++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      per = lo;
    }
  });
  return per;
}
/** ドラッグで見下ろす角を変えられる範囲 */
export const tiltOf = (tilt: number): number => clamp(tilt, -0.4, 1.1);
