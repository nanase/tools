/** 交差点の例と交通量の例 */
import type { Axis, Cross, Layout } from './road';
import type { Timing } from './signal';

/** 専用レーンの選び方 */
export type Bay = 'none' | 'left' | 'right' | 'both';
export const bayOf = (a: Axis): Bay => (a.left ? (a.right ? 'both' : 'left') : a.right ? 'right' : 'none');
export const axisOf = (through: number, bay: Bay): Axis => ({
  through,
  left: bay === 'left' || bay === 'both',
  right: bay === 'right' || bay === 'both',
});

export interface Preset {
  id: string;
  name: string;
  note: string;
  layout: Layout;
  timing: Timing;
}
const layout = (ew: Axis, ns: Axis, cross: Cross): Layout => ({ axes: [ew, ns], cross });

export const PRESETS: readonly Preset[] = [
  {
    id: 'main',
    name: '大通りと細い道',
    note: '大通りに右折のレーンと右折矢印があります',
    layout: layout(axisOf(2, 'right'), axisOf(1, 'none'), 'zebra'),
    timing: { green: [40, 30], arrow: [8, 0], yellow: 3, allRed: 2, walk: 40 },
  },
  {
    id: 'small',
    name: '細い道どうし',
    note: '1 車線なので、右折待ちの車が後ろの車を止めます',
    layout: layout(axisOf(1, 'none'), axisOf(1, 'none'), 'zebra'),
    timing: { green: [30, 30], arrow: [0, 0], yellow: 3, allRed: 2, walk: 40 },
  },
  {
    id: 'big',
    name: '大通りどうし',
    note: '左折・直進・右折の車線をすべて分けています',
    layout: layout(axisOf(3, 'both'), axisOf(2, 'both'), 'zebra'),
    timing: { green: [42, 36], arrow: [10, 8], yellow: 3, allRed: 3, walk: 50 },
  },
  {
    id: 'scramble',
    name: '駅前のスクランブル',
    note: '車をすべて止めて、歩行者が斜めにも渡ります',
    layout: layout(axisOf(2, 'right'), axisOf(1, 'right'), 'scramble'),
    timing: { green: [32, 24], arrow: [6, 5], yellow: 3, allRed: 2, walk: 42 },
  },
];

export interface Demand {
  cars: number[];
  right: number;
  walkers: number;
}
/** 交通量の例。車線の数に合わせて台数を決める */
export const EXAMPLES = {
  normal: { name: 'ふつう', lane: 270, right: 20, walkers: 100 },
  busy: { name: '混雑', lane: 480, right: 20, walkers: 100 },
  right: { name: '右折が多い', lane: 270, right: 40, walkers: 100 },
  walkers: { name: '歩行者が多い', lane: 270, right: 20, walkers: 600 },
} as const;
export type ExampleId = keyof typeof EXAMPLES;
export const EXAMPLE_IDS = Object.keys(EXAMPLES) as ExampleId[];

export function demandOf(id: ExampleId, { axes }: Layout): Demand {
  const { lane, right, walkers } = EXAMPLES[id];
  return { cars: [0, 1, 2, 3].map((i) => Math.round((lane * axes[i % 2].through) / 10) * 10), right, walkers };
}
export const exampleOf = (d: Demand, l: Layout): ExampleId | undefined =>
  EXAMPLE_IDS.find((k) => {
    const e = demandOf(k, l);
    return e.right === d.right && e.walkers === d.walkers && e.cars.every((v, i) => v === d.cars[i]);
  });
