/**
 * 半径の分布。半径は、曲線を何倍に広げた所に点を置くかの倍率である。
 * 指数 p と散らばり方 y の 2 つで決める。y = 0 では x と y が独立になり、y < 0 では遠い値がなくなって、
 * y = −1 で曲線の上だけに点がのる。y > 0 では遠い値が増える
 */
import { P_INF } from './curve';
import { betaI, gammaP } from './special';

export interface Radius {
  /** 半径が r 以下になる割合 */
  within(r: number): number;
  /** U₁（0 より大きく 1 以下）から半径を求める。U₁ が小さいほど遠い */
  from(u: number): number;
  /** 倍率 r の所の、平面での点の出やすさ。全体の大きさはそろえていない */
  height(r: number): number;
  /** 半径の上限。ない分布では Infinity */
  end: number;
  /** 半径が 1 つの値に決まり、点が曲線の上だけにのる */
  edge: boolean;
}

/** y がこの幅に入れば、独立の線の上とみなす */
export const ON_LINE = 0.004;
/** y がこの値以下なら、点は曲線の上だけにのる */
export const EDGE_Y = -0.995;
/** 縦の位置 y から、ベータ分布とベータプライム分布の 2 つ目の形の値を決める */
export const shapeOf = (y: number): number => 1.5 * (1 / Math.abs(y) - 1);

/** within の表から from を作る。表は初めて使うときに作る */
function inverse(within: (r: number) => number, end: number): (u: number) => number {
  const M = 3000,
    lo = Math.log(1e-4),
    hi = Math.log(Math.min(end, 1e4)),
    at = (i: number): number => Math.exp(lo + ((hi - lo) * i) / M);
  let table: Float64Array | undefined;
  return (u) => {
    table ??= Float64Array.from({ length: M + 1 }, (_, i) => within(at(i)));
    const t = 1 - u;
    let a = 0,
      b = M;
    if (t <= table[0]) return at(0);
    if (t >= table[M]) return at(M);
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (table[m] <= t) a = m;
      else b = m;
    }
    return at(a + (t - table[a]) / (table[b] - table[a] || 1));
  };
}

const edge = (end: number): Radius => ({
  within: (r) => (r < end ? 0 : 1),
  from: () => end,
  height: () => 1,
  end,
  edge: true,
});
/** 曲線の中に一様に散らばる */
const FILL: Radius = {
  within: (r) => Math.min(1, r * r),
  from: (u) => Math.sqrt(1 - u),
  height: () => 1,
  end: 1,
  edge: false,
};
/** ボックス＝ミュラー法の半径（レイリー分布）。U₁ と 1 − U₁ は同じ分布なので、画面の式に合わせて U₁ を使う */
const NORMAL: Radius = {
  within: (r) => -Math.expm1((-r * r) / 2),
  from: (u) => Math.sqrt(-2 * Math.log(u)),
  height: (r) => Math.exp((-r * r) / 2),
  end: Number.POSITIVE_INFINITY,
  edge: false,
};

/** 指数 p の曲線に、散らばり方 y（−1〜1 未満）で点を置くときの半径の分布 */
export function radiusOf(p: number, y: number): Radius {
  if (p >= P_INF) return y <= EDGE_Y ? edge(1) : FILL;
  const s = 2 / p;
  if (Math.abs(y) < ON_LINE) {
    if (p === 2) return NORMAL;
    /* 半径の p 乗を p で割った値が、形 2/p のガンマ分布に従う */
    const within = (r: number): number => gammaP(s, r ** p / p);
    return {
      within,
      from: inverse(within, Number.POSITIVE_INFINITY),
      height: (r) => Math.exp(-(r ** p) / p),
      end: Number.POSITIVE_INFINITY,
      edge: false,
    };
  }
  const a = shapeOf(y);
  if (y < 0) {
    /* 半径の p 乗が、ベータ分布の w 倍になる。a を大きくすると、上のガンマ分布に近づく */
    const w = (Math.max(0, a) + s) * p,
      end = w ** (1 / p);
    if (y <= EDGE_Y) return edge(end);
    const within = (r: number): number => (r >= end ? 1 : betaI(s, a, r ** p / w));
    return {
      within,
      from: inverse(within, end),
      height: (r) => Math.max(1e-9, 1 - r ** p / w) ** (a - 1),
      end,
      edge: false,
    };
  }
  /* 半径の p 乗が、ベータプライム分布の w 倍になる */
  const w = a * p,
    within = (r: number): number => {
      const z = r ** p / w;
      return betaI(s, a, z / (1 + z), 1 / (1 + z));
    };
  return {
    within,
    from: inverse(within, Number.POSITIVE_INFINITY),
    height: (r) => (1 + r ** p / w) ** -(a + s),
    end: Number.POSITIVE_INFINITY,
    edge: false,
  };
}
