/** 画面に出す文と数の書き方 */
import type { Metric } from './network';
import type { Method, Result } from './search';

export const NO_ROUTE = '目的地に着く経路がありません。';

/** 選んだ探し方の 1 行の説明 */
export function describe(how: Method, metric: Metric, weight: number): string {
  const time = metric === 'time';
  if (how === 'dijkstra')
    return time
      ? '出発点から早く着ける順に確定すると、最短時間の経路が必ず見つかります。'
      : '出発点から近い順に確定すると、最短経路が必ず見つかります。';
  if (how === 'bi') return '出発点と目的地の両側から確定します。';
  if (how === 'greedy') return '目的地への直線距離だけで順番を決めるので、最短とは限りません。';
  if (how === 'bfs') return '道の本数だけで順番を決めるので、最短とは限りません。';
  if (weight === 0) return 'ダイクストラ法と同じ順になります。';
  if (weight < 1) return '見積もりを小さくすると、調べる範囲が広がります。';
  if (weight > 1) return `最短とは限りませんが、長くても ${weight} 倍までです。`;
  return time
    ? '出発点からの時間に、最も速い道を直線で走った時間を足した順に確定します。'
    : '出発点からの道のりに、目的地までの直線距離を足した順に確定します。';
}

/** 上の行に出しうる文。高さを取っておくのに使う */
export const sayings = (methods: readonly Method[], widest: number): string[] => [
  NO_ROUTE,
  ...methods.flatMap((how) =>
    (['dist', 'time'] as const).flatMap((metric) => [0, 0.5, 1, widest].map((w) => describe(how, metric, w))),
  ),
];

export function showCost(v: number, metric: Metric): string {
  if (!Number.isFinite(v)) return '—';
  return metric === 'dist' ? `${(v / 1000).toFixed(2)} km` : `${(v / 60).toFixed(1)} 分`;
}

/** 最短の道より長いか。計算の丸めの差は数えない */
export const isLonger = (r: Result, best: Result): boolean => r.found && r.cost > best.cost * (1 + 1e-6);

/** 最短の道よりどれだけ長いか。同じなら空 */
export function showExcess(r: Result, best: Result): string {
  if (!isLonger(r, best)) return '';
  const p = (r.cost / best.cost - 1) * 100;
  return `最短より ${p < 0.1 ? '0.1 % 未満だけ' : `${p.toFixed(1)} % `}長い`;
}
