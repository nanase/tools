/**
 * 地形。横は km、高さは絵の px で決めて m に直す。低い所を大きく見せるため、px は m の 0.55 乗に比例する。
 * 計算と絵が同じ地形を使い、絵に見える山がそのまま電波を遮る
 */
import { clamp } from '@lib/num/clamp';
import type { AreaKind } from './propagation';

const SCALE = 4.65,
  POWER = 0.55;
/** 海抜 [m] → 絵の高さ [px] */
export const toPx = (m: number): number => SCALE * Math.max(0, m) ** POWER;
/** 絵の高さ [px] → 海抜 [m] */
export const toMeters = (px: number): number => (Math.max(0, px) / SCALE) ** (1 / POWER);

type Span = readonly [from: number, to: number];

/** 山と丘。points は [km, px] の折れ線、ないものは center・half・height のなだらかな丘 */
export type Hill = { name: string } & (
  | { points: readonly (readonly [number, number])[] }
  | { center: number; half: number; height: number }
);

export interface Building {
  x: number;
  /** 高さと、電波を反射する面の幅 [m] */
  h: number;
  w: number;
  /** 絵の幅 [px] */
  px: number;
}

export interface TerrainDef {
  name: string;
  km: number;
  /** 目盛りの間隔 [km]（広い画面、狭い画面） */
  ticks: readonly [number, number];
  /** 奥の景色。稜線 [奥の高さ, 奥の振れ, 手前の高さ, 手前の振れ]・ビルの並び・沖 */
  far: readonly [number, number, number, number] | 'city' | 'sea';
  /** 塔・人・B 局の始めの位置 [km] */
  start: readonly [tx: number, rx: number, tx2: number];
  /** 飛行機の高さ [上り始め km, 低い所 m, 高い所 m] */
  plane: readonly [number, number, number];
  /** 雑音の区分。挙げていない所は rest */
  areas: readonly (readonly [...Span, AreaKind])[];
  rest: AreaKind;
  hills: readonly Hill[];
  buildings: readonly Building[];
  /** 低い土地のゆるい起伏 [px] */
  base?: (x: number) => number;
  sea?: readonly Span[];
  /** 見通しの限界の線を出す（遠くまで平らな地形） */
  horizon?: boolean;

  /* ここから下は絵だけに使う */
  /** 家並み [km, km, 間隔] */
  houses: readonly (readonly [...Span, number])[];
  /** 低いビルの並び [km, km, 低いほう px, 高さの幅 px] */
  lowRise: readonly (readonly [...Span, number, number])[];
  trees: number;
  grove?: Span;
  rows?: readonly Span[];
  mills?: readonly number[];
  /** 雪の線 [px] */
  snow?: number;
  mist?: boolean;
  lighthouse?: number;
}

/** 尾根の折れ線。half 半分の幅、height 頂の高さ [px]、skew 傾きの偏り */
const ridge = (center: number, half: number, height: number, skew: number): Hill => ({
  name: '峰',
  points: (
    [
      [-1, 0],
      [-0.78, 0.13],
      [-0.56, 0.3 + skew],
      [-0.34, 0.58],
      [-0.14, 0.9],
      [0, 1],
      [0.12, 0.88],
      [0.36, 0.6 - skew],
      [0.58, 0.28],
      [0.8, 0.1],
      [1, 0],
    ] as const
  ).map(([u, v]) => [center + u * half, v * height] as const),
});

const tower = (x: number, h: number, w: number, px: number): Building => ({ x, h, w, px });

export const TERRAINS: readonly TerrainDef[] = [
  {
    name: '山と町',
    km: 40,
    ticks: [5, 10],
    far: [66, 34, 34, 20],
    start: [4, 10, 38.2],
    plane: [8, 400, 1250],
    rest: 'rural',
    hills: [
      { name: '丘', center: 4, half: 2.7, height: 88 },
      { name: '丘', center: 38.2, half: 2.7, height: 62 },
      {
        name: '山',
        points: [
          [14.4, 0],
          [15.3, 26],
          [16, 50],
          [16.6, 66],
          [17.3, 112],
          [18, 142],
          [18.8, 192],
          [19, 196],
          [19.6, 168],
          [20.1, 150],
          [20.8, 94],
          [21.4, 60],
          [22.1, 20],
          [22.8, 0],
        ],
      },
    ],
    buildings: [
      tower(28.9, 62, 70, 17),
      tower(31.7, 200, 90, 22),
      tower(32.9, 130, 75, 18),
      tower(34.1, 240, 90, 23),
      tower(35.3, 105, 70, 18),
    ],
    areas: [
      [28.5, 36, 'city'],
      [6.5, 13.5, 'resid'],
      [26, 28.5, 'resid'],
      [14.4, 23, 'quiet'],
    ],
    houses: [
      [7, 13.4, 0.42],
      [25.6, 28.2, 0.5],
    ],
    lowRise: [[28.7, 36, 16, 22]],
    trees: 120,
  },
  {
    name: '平野',
    km: 100,
    ticks: [10, 20],
    far: [26, 9, 13, 5],
    start: [8, 26, 92],
    plane: [0, 900, 900],
    rest: 'rural',
    horizon: true,
    hills: [],
    base: (x) => 2.6 + 1.7 * Math.sin(x * 0.19) + 1.1 * Math.sin(x * 0.47 + 1),
    sea: [[46.4, 48.6]],
    buildings: [],
    areas: [
      [2, 15, 'resid'],
      [66, 74, 'resid'],
    ],
    houses: [
      [3, 13.6, 1.1],
      [30, 33, 1.5],
      [54.5, 56.5, 1.4],
      [66.5, 73.5, 1.1],
    ],
    lowRise: [],
    mills: [36, 38.6, 41.2, 43.8],
    rows: [
      [16, 29],
      [57.5, 65],
      [75.5, 90],
    ],
    trees: 110,
  },
  {
    name: '盆地',
    km: 40,
    ticks: [5, 10],
    far: [112, 40, 62, 26],
    start: [7, 18, 33.2],
    plane: [0, 1250, 1250],
    rest: 'rural',
    snow: 138,
    hills: [
      {
        name: '山',
        points: [
          [2, 0],
          [2.9, 30],
          [4, 76],
          [5.2, 124],
          [6.3, 172],
          [7, 186],
          [7.7, 164],
          [8.7, 108],
          [9.7, 52],
          [10.6, 16],
          [11.4, 0],
        ],
      },
      {
        name: '山',
        points: [
          [28.2, 0],
          [29.2, 24],
          [30.3, 74],
          [31.4, 122],
          [32.6, 180],
          [33.2, 192],
          [34, 172],
          [35.2, 118],
          [36.4, 66],
          [37.6, 24],
          [38.6, 0],
        ],
      },
    ],
    buildings: [tower(18.9, 48, 45, 16), tower(20.4, 70, 50, 17), tower(22, 40, 45, 16)],
    areas: [
      [17, 23.4, 'city'],
      [12, 17, 'resid'],
      [23.4, 27.5, 'resid'],
      [0, 11, 'quiet'],
      [28.5, 40, 'quiet'],
    ],
    houses: [
      [12, 17.2, 0.42],
      [23.4, 27.6, 0.42],
    ],
    lowRise: [[17.5, 23.2, 11, 10]],
    trees: 120,
  },
  {
    name: '峰と谷',
    km: 30,
    ticks: [5, 10],
    far: [134, 40, 92, 34],
    start: [3.4, 12.2, 26.4],
    plane: [0, 1250, 1250],
    rest: 'quiet',
    mist: true,
    hills: [
      ridge(3.4, 2.7, 112, 0.04),
      ridge(9, 2.9, 158, -0.04),
      ridge(15, 2.8, 194, 0.02),
      ridge(20.8, 2.7, 138, -0.03),
      ridge(26.4, 2.8, 170, 0.03),
    ],
    buildings: [],
    areas: [
      [5.8, 6.5, 'rural'],
      [11.7, 12.5, 'rural'],
      [17.5, 18.3, 'rural'],
      [23.2, 23.9, 'rural'],
    ],
    houses: [
      [5.9, 6.4, 0.42],
      [11.8, 12.6, 0.42],
      [17.5, 18.4, 0.42],
      [23.3, 23.9, 0.42],
    ],
    lowRise: [],
    trees: 420,
  },
  {
    name: 'ビル街',
    km: 16,
    ticks: [2, 4],
    far: 'city',
    start: [1.2, 4.5, 15],
    plane: [0, 450, 450],
    rest: 'city',
    hills: [],
    buildings: [
      tower(0.5, 72, 60, 26),
      tower(1.95, 88, 50, 22),
      tower(2.6, 64, 60, 27),
      tower(3.3, 112, 50, 22),
      tower(4.02, 76, 60, 26),
      tower(5.35, 60, 60, 27),
      tower(6.05, 98, 50, 22),
      tower(7.2, 292, 95, 30),
      tower(8.1, 176, 60, 24),
      tower(9, 84, 60, 27),
      tower(9.75, 128, 50, 22),
      tower(10.5, 70, 60, 26),
      tower(11.6, 310, 95, 30),
      tower(12.5, 150, 60, 24),
      tower(13.3, 236, 80, 27),
      tower(14.2, 92, 60, 26),
    ],
    areas: [],
    houses: [],
    lowRise: [
      [0.04, 4.26, 13, 22],
      [5.02, 15.98, 13, 22],
    ],
    grove: [4.3, 4.98],
    trees: 0,
  },
  {
    name: '海と島',
    km: 60,
    ticks: [10, 20],
    far: 'sea',
    start: [6, 44, 47.2],
    plane: [0, 700, 700],
    rest: 'quiet',
    horizon: true,
    sea: [
      [13, 26.2],
      [28, 42.2],
      [52.4, 60.1],
    ],
    hills: [
      { name: '丘', center: 6, half: 4.8, height: 96 },
      { name: '島', center: 27.1, half: 1, height: 20 },
      {
        name: '島',
        points: [
          [42, 0],
          [42.9, 7],
          [44.2, 22],
          [45.2, 60],
          [46.2, 102],
          [47.2, 124],
          [47.8, 112],
          [48.7, 70],
          [49.8, 28],
          [51, 8],
          [52.5, 0],
        ],
      },
    ],
    buildings: [],
    areas: [
      [8, 13, 'resid'],
      [0, 8, 'rural'],
      [42, 52.4, 'rural'],
    ],
    houses: [
      [9.6, 12.8, 0.62],
      [42.9, 44.5, 0.62],
      [50.2, 52, 0.7],
    ],
    lowRise: [],
    lighthouse: 27.1,
    trees: 90,
  },
  {
    name: '平野と海',
    km: 200,
    ticks: [20, 50],
    far: [30, 12, 15, 6],
    start: [70, 100, 20],
    plane: [0, 900, 900],
    rest: 'rural',
    horizon: true,
    hills: [
      {
        name: '山',
        points: [
          [-2.5, 104],
          [2.5, 168],
          [5, 196],
          [7.5, 174],
          [10.5, 128],
          [14, 80],
          [17.5, 42],
          [21, 14],
          [24, 0],
        ],
      },
    ],
    base: (x) => (x < 112 ? 2.4 + 1.5 * Math.sin(x * 0.09) + 0.9 * Math.sin(x * 0.31 + 1) : 0),
    sea: [[112, 201]],
    buildings: [],
    areas: [
      [62, 80, 'city'],
      [44, 62, 'resid'],
      [80, 98, 'resid'],
      [112, 200, 'quiet'],
    ],
    houses: [
      [20, 27, 1.4],
      [44, 61.5, 1],
      [80.5, 98, 1],
      [104, 110, 1.4],
    ],
    lowRise: [[62.5, 79.5, 12, 16]],
    rows: [
      [28, 42],
      [99, 103],
    ],
    lighthouse: 111.2,
    trees: 110,
  },
];

/** 電波を遮る頂の候補。g が同じものは 1 つの山 */
export interface Edge {
  x: number;
  /** 海抜 [m] */
  h: number;
  name: string;
  g: number;
}
/** 電波を返す山の斜面。dir は斜面の向く側（−1 左、+1 右） */
export interface Slope {
  x: number;
  dir: -1 | 1;
}
/** ビルはまとめて 1 つの山として扱う */
const BUILDINGS = -1;
/** 頂の候補にする高さと、反射する斜面のある山の高さ [px] */
const EDGE_PX = 22,
  SLOPE_PX = 90;

/** 折れ線に足す、尾根の細かな凹凸 [px] */
const rough = (x: number) => Math.sin(x * 9.1) * 2.6 + Math.sin(x * 21.7 + 1) * 1.6 + Math.sin(x * 47 + 2) * 0.8;

export const spanOf = (h: Hill): Span =>
  'points' in h ? [h.points[0][0], h.points[h.points.length - 1][0]] : [h.center - h.half, h.center + h.half];
/** 頂の高さ [px]（細かな凹凸は含まない） */
export const peakOf = (h: Hill): number => ('points' in h ? Math.max(...h.points.map((p) => p[1])) : h.height);
/** 頂の位置 [km] */
export const peakAt = (h: Hill): number => {
  if (!('points' in h)) return h.center;
  const top = peakOf(h);
  return (h.points.find((p) => p[1] === top) ?? h.points[0])[0];
};

export class Terrain {
  readonly km: number;
  readonly edges: readonly Edge[];
  readonly slopes: readonly Slope[];

  constructor(readonly def: TerrainDef) {
    this.km = def.km;
    const edges: Edge[] = [],
      slopes: Slope[] = [],
      grid = this.km / 200,
      fine = this.km / 400;
    def.hills.forEach((f, g) => {
      const [a, b] = spanOf(f);
      for (let x = Math.ceil(a / grid) * grid; x <= b; x += grid) {
        const p = this.hillPx(f, x);
        if (p > EDGE_PX) edges.push({ x, h: toMeters(p), name: f.name, g });
      }
      const top = peakOf(f);
      if (!('points' in f) || top <= SLOPE_PX) return;
      /* 頂の 57 % の高さの斜面で反射させる */
      let l = peakAt(f),
        r = l;
      while (this.hillPx(f, l) > top * 0.57) l -= fine;
      while (this.hillPx(f, r) > top * 0.57) r += fine;
      slopes.push({ x: l, dir: -1 }, { x: r, dir: 1 });
    });
    for (const b of def.buildings) edges.push({ x: b.x, h: b.h, name: 'ビル', g: BUILDINGS });
    this.edges = edges;
    this.slopes = slopes;
  }

  /** 山 1 つの、x [km] での高さ [px] */
  private hillPx(f: Hill, x: number): number {
    if (!('points' in f)) {
      const u = (x - f.center) / f.half;
      return Math.abs(u) < 1 ? f.height * Math.cos((u * Math.PI) / 2) ** 2 : 0;
    }
    const p = f.points,
      n = p.length;
    if (x <= p[0][0] || x >= p[n - 1][0]) return 0;
    let i = 1;
    while (p[i][0] < x) i++;
    const [a, u] = p[i - 1],
      [b, w] = p[i],
      v = u + ((w - u) * (x - a)) / (b - a);
    return Math.max(0, v + rough((x * 40) / this.km) * Math.min(1, v / 40));
  }

  wet(x: number): boolean {
    for (const [a, b] of this.def.sea ?? []) if (x > a && x < b) return true;
    return false;
  }

  /** x [km] の地面の高さ [px] */
  px(x: number): number {
    const { base, hills } = this.def;
    let p = base && !this.wet(x) ? base(x) : 0;
    for (const f of hills) p = Math.max(p, this.hillPx(f, x));
    return p;
  }

  /** x [km] の地面の海抜 [m] */
  height(x: number): number {
    return toMeters(this.px(x));
  }

  area(x: number): AreaKind {
    for (const [a, b, k] of this.def.areas) if (x >= a && x < b) return k;
    return this.def.rest;
  }

  /** 絵の端から少し内側に収める */
  clampX(x: number): number {
    return clamp(x, this.km * 0.01, this.km * 0.99);
  }

  /** 塔は水の上に置かない。いちばん近い岸へ寄せる */
  ashore(x: number): number {
    for (const [a, b] of this.def.sea ?? [])
      if (x > a - 0.2 && x < b + 0.2) {
        const l = a - 0.25,
          r = b + 0.25;
        return r > this.km || (x - a < b - x && l > 0) ? l : r;
      }
    return x;
  }

  /** 飛行機の高さ [m]。上る所は 5.7° */
  planeHeight(x: number): number {
    const [from, low, high] = this.def.plane;
    return clamp(low + (x - from) * 100, low, high);
  }
}
