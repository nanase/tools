/** 4 ビット CPU の図の配置: 広い画面の横の図（wide）と、狭い画面の縦の図（narrow）の部品と線の位置 */
import type { Pt } from '@lib/gfx/iso';

export type Kind = 'wide' | 'narrow';
/** 左・上・幅・高さ。箱では上の面と右の面も入れた広さ */
export type Rect = readonly [number, number, number, number];
export interface Layout {
  vb: Rect;
  /** バス: 向き（h 横・v 縦）、位置、両端 */
  bus: { d: 'h' | 'v'; at: number; a: number; b: number };
  /** 箱。並びは図に出す順で、Tab で移る順（横の図は ROM → 入力、縦の図は入力 → ROM）になる */
  blk: Record<string, Rect>;
  /** 箱の縁の点（バスへ垂直に結ぶ） */
  stub: Record<string, Pt>;
  /** バスを通らない線: 命令の読み出し（fetch・ir）と ALU への線 */
  wire: Record<string, readonly Pt[]>;
}

export const LAYOUTS: Record<Kind, Layout> = {
  wide: {
    vb: [0, 0, 1164, 556],
    bus: { d: 'h', at: 276, a: 518, b: 1136 },
    blk: {
      rom: [16, 10, 442, 530],
      ir: [486, 14, 222, 200],
      pc: [486, 346, 140, 130],
      in: [730, 14, 184, 200],
      out: [936, 14, 212, 200],
      A: [648, 346, 128, 130],
      B: [798, 346, 128, 130],
      alu: [972, 346, 96, 130],
      c: [1086, 346, 66, 130],
    },
    stub: {
      /* 数の 4 ビットの中央 */
      n: [644.5, 214],
      in: [817, 214],
      out: [1037, 214],
      pc: [558, 346],
      Ai: [684, 346],
      Ao: [748, 346],
      Bi: [834, 346],
      Bo: [898, 346],
      alu: [1024, 346],
    },
    wire: {
      fetch: [
        [486, 420],
        [456, 420],
      ],
      ir: [
        [456, 128],
        [486, 128],
      ],
      Aalu: [
        [706, 476],
        [706, 524],
        [955, 524],
        [955, 452],
        [972, 452],
      ],
      Balu: [
        [856, 476],
        [856, 502],
        [938, 502],
        [938, 402],
        [972, 402],
      ],
      aluc: [
        [1064, 412],
        [1086, 412],
      ],
    },
  },
  narrow: {
    vb: [0, 0, 400, 1132],
    bus: { d: 'v', at: 203, a: 40, b: 486 },
    blk: {
      ir: [22, 10, 152, 190],
      in: [22, 222, 152, 120],
      pc: [22, 364, 152, 108],
      rom: [20, 584, 370, 532],
      out: [232, 10, 156, 98],
      A: [232, 126, 138, 106],
      B: [232, 250, 138, 106],
      alu: [232, 374, 138, 92],
      c: [232, 492, 138, 54],
    },
    stub: {
      n: [170, 160],
      in: [170, 290],
      pc: [170, 422],
      out: [232, 62],
      Ai: [232, 160],
      Ao: [232, 206],
      Bi: [232, 284],
      Bo: [232, 330],
      alu: [232, 424],
    },
    wire: {
      fetch: [
        [92, 472],
        [92, 584],
      ],
      ir: [
        [20, 650],
        [9, 650],
        [9, 100],
        [22, 100],
      ],
      Aalu: [
        [364, 184],
        [391, 184],
        [391, 442],
        [366, 442],
      ],
      Balu: [
        [364, 308],
        [380, 308],
        [380, 404],
        [366, 404],
      ],
      aluc: [
        [294, 466],
        [294, 492],
      ],
    },
  },
};

/** バスへの線: [名前, 読み出し元か] */
export const STUBS: readonly [string, boolean][] = [
  ['n', true],
  ['in', true],
  ['alu', true],
  ['Ao', true],
  ['Bo', true],
  ['out', false],
  ['pc', false],
  ['Ai', false],
  ['Bi', false],
];
/** バスへの線の両端。読み出し元は箱からバスへ、書き込み先はバスから箱へ */
export function stubPts(L: Layout, key: string, isSrc: boolean): readonly [Pt, Pt] {
  const p = L.stub[key],
    b: Pt = L.bus.d === 'h' ? [p[0], L.bus.at] : [L.bus.at, p[1]];
  return isSrc ? [p, b] : [b, p];
}
