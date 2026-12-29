/** 端子の格子を回路図の座標に置く。図に入れる範囲と格子の間隔も、図の大きさから決める */
import { TAIL } from '@lib/circuit/board/kit';
import type { Frame } from '@lib/circuit/board/view';
import type { Pt } from '@lib/circuit/parts';
import { COLS, col, type Part, ROWS, row } from './net';

export type { Pt };
/** 格子の間隔 */
export interface Geo {
  dx: number;
  dy: number;
}
/** 端子の番号のすべて */
export const NODES: readonly number[] = Array.from({ length: COLS * ROWS }, (_, i) => i);

export const at = (g: Geo, n: number): Pt => [col(n) * g.dx, row(n) * g.dy];
export const vert = (p: { a: number; b: number }): boolean => col(p.a) === col(p.b);
export function mid(g: Geo, p: { a: number; b: number }): Pt {
  const [a, b] = [at(g, p.a), at(g, p.b)];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}
/** 部品の本体の半分の長さ。電池は電圧が高いほど長くする */
export function half(p: Part, g: Geo): number {
  const room = (vert(p) ? g.dy : g.dx) / 2 - 15;
  return Math.min(room, p.k === 'bat' ? (Math.round(p.v / 1.5) * 15) / 2 + 2 : 24);
}
/** 部品の足の先（a の側・b の側） */
export function pads(p: Part, g: Geo): [Pt, Pt] {
  const [a, b] = [at(g, p.a), at(g, p.b)],
    l = Math.hypot(b[0] - a[0], b[1] - a[1]),
    [x, y] = mid(g, p),
    h = half(p, g) + TAIL,
    [ux, uy] = [((b[0] - a[0]) / l) * h, ((b[1] - a[1]) / l) * h];
  return [
    [x - ux, y - uy],
    [x + ux, y + uy],
  ];
}

export interface Room {
  /** 図の大きさ [CSS の px] */
  w: number;
  h: number;
  /** 小さい図（スマートフォン） */
  slim: boolean;
  /** 組み替え中は、部品のない端子も図に入れる */
  build: boolean;
  /** 図の下端に、大きすぎる電流のメッセージが出ている */
  warned: boolean;
}
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** 使っている端子と、その周りに書く値が収まる範囲を決める */
export function plan(parts: readonly Part[], { w, h, slim, build, warned }: Room): { geo: Geo; frame: Frame } {
  const scale = slim ? 1.12 : 1.75,
    used = build || !parts.length ? NODES : parts.flatMap((p) => [p.a, p.b]),
    [c0, c1] = [Math.min(...used.map(col)), Math.max(...used.map(col))],
    [r0, r1] = [Math.min(...used.map(row)), Math.max(...used.map(row))];
  /* 横の部品の名前が上か下に出る行では、余白を広げる */
  const named = (r: number): boolean => build || parts.some((p) => p.k !== 'wire' && !vert(p) && row(p.a) === r);
  const left = slim ? 58 : 76,
    /* 右端の列が 3 列目より手前なら、測った値がその部品の右に出る */
    right = (slim ? (build ? 80 : 74) : 82) + (!build && c1 < COLS - 1 ? 26 : 0),
    top = slim ? (named(r0) ? 57 : 44) : named(r0) ? 56 : 40,
    bottom = (slim ? (named(ROWS - 1) ? 54 : 36) : named(ROWS - 1) ? 60 : 38) + (warned ? (slim ? 42 : 22) : 0);
  const [nx, ny] = [Math.max(1, c1 - c0), Math.max(1, r1 - r0)],
    geo = {
      dx: clamp((w / scale - left - right) / nx, 96, 210),
      dy: clamp((h / scale - top - bottom) / ny, 104, 235),
    };
  const [fw, fh] = [nx * geo.dx + left + right, ny * geo.dy + top + bottom],
    hh = Math.max(fh, (fw * h) / w) / 2,
    cx = c0 * geo.dx + (nx * geo.dx + right - left) / 2,
    cy = r0 * geo.dy + (ny * geo.dy + bottom - top) / 2;
  return {
    geo,
    frame: {
      cx,
      cy,
      hw: (hh * w) / h,
      hh,
      fit: [cx - 1, cy - 1, cx + 1, cy + 1],
      board: [cx - 900, cy - 700, cx + 900, cy + 700],
    },
  };
}
