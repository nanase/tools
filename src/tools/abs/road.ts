/**
 * 路面ごとの、すべり s（スリップ率 0〜1）と摩擦係数の関係。μ = c1(1 − exp(−c2·s)) − c3·s（Burckhardt の 3 係数の式）。
 * 砂利は、車輪が止まるほど大きい曲線（Choi 2008 の図 1）。大きさは、深さ約 5 cm の砂利での制動の試験に合わせた:
 * ABS なし 0.59〜0.66 G・あり 0.37〜0.52 G（Macnabb 1998）、ABS ありの距離が平均 27.2 % 長い（Forkenbrock 1999）
 */
export type RoadId = 'dry' | 'wet' | 'gravel' | 'snow' | 'ice';
export interface Road {
  id: RoadId;
  name: string;
  c: readonly [number, number, number];
  /** 山の頂上のすべりと摩擦 */
  best: number;
  peak: number;
  lock: number;
}

/** ペダルを踏み込んだときの圧力の上限。摩擦係数と同じ物差しで表す */
export const FULL = 1.55;
/** 図の圧力の物差しの上の端。滑り出す圧力（摩擦の頂上）の 1.35 倍までを見せる */
export const pressureTop = (r: Road): number => Math.min(FULL, r.peak * 1.35);

const make = (id: RoadId, name: string, c: readonly [number, number, number]): Road => {
  const [a, b, d] = c,
    best = d > 0 ? Math.min(1, Math.log((a * b) / d) / b) : 1;
  return { id, name, c, best, peak: a * (1 - Math.exp(-b * best)) - d * best, lock: a * (1 - Math.exp(-b)) - d };
};
export const ROADS: Readonly<Record<RoadId, Road>> = {
  dry: make('dry', '乾いた舗装', [1.2801, 23.99, 0.52]),
  wet: make('wet', '濡れた舗装', [0.857, 33.822, 0.347]),
  gravel: make('gravel', '砂利', [0.525, 16, -0.095]),
  snow: make('snow', '圧雪', [0.1946, 94.129, 0.0646]),
  ice: make('ice', '氷', [0.05, 306.39, 0.001]),
};
export const ROAD_IDS: readonly RoadId[] = ['dry', 'wet', 'gravel', 'snow', 'ice'];
export const grip = (r: Road, s: number): number => r.c[0] * (1 - Math.exp(-r.c[1] * s)) - r.c[2] * s;
