/** 「もしも」の項目と、違いが見えるようにそろえる交通量 */
import type { Rule } from './driving';

/** 交通量の例。cars は東・南・西・北から入る車 [台/時]、walkers は横断歩道 1 本を渡る人 [人/時] */
export interface Example {
  name: string;
  cars: readonly number[];
  walkers: number;
}
const BUSY = 620;
const MANY_WALKERS = 200;
export const EXAMPLES = {
  even: { name: '均等', cars: [450, 450, 450, 450], walkers: 30 },
  bias: { name: '東からが多い', cars: [900, 250, 250, 250], walkers: 30 },
  busy: { name: '混雑', cars: [BUSY, BUSY, BUSY, BUSY], walkers: 30 },
  walkers: { name: '歩行者が多い', cars: [450, 450, 450, 450], walkers: MANY_WALKERS },
} as const satisfies Record<string, Example>;
export type ExampleId = keyof typeof EXAMPLES;
export const EXAMPLE_IDS = Object.keys(EXAMPLES) as ExampleId[];

export interface WhatIf {
  rule: Rule;
  name: string;
  note: string;
  /** これより交通量が少なければ、ここまで増やす。tag はメニューでの断り、say は増やしている間の知らせ */
  need?: { cars?: number; walkers?: number; tag: string; say: string };
}

export const WHAT_IFS: readonly WhatIf[] = [
  { rule: 'none', name: 'なし', note: '環道（中央の島を回る道）の車が優先です' },
  { rule: 'enter', name: '入る車が優先', note: '環道の車が道を譲り、出口までふさがります' },
  {
    rule: 'kind',
    name: '親切に譲る',
    note: '環道の車が止まって、待つ車を入れます',
    need: { cars: BUSY, tag: '混雑で比較', say: `入る車を ${BUSY} 台/時以上に変更中` },
  },
  { rule: 'stop', name: '必ず一時停止', note: '環道が空いていても、入口で一度止まります' },
  {
    rule: 'timid',
    name: '全員が慎重すぎる',
    note: 'ふだんより 3.5 秒長いすき間を待ちます',
    need: { cars: BUSY, tag: '混雑で比較', say: `入る車を ${BUSY} 台/時以上に変更中` },
  },
  {
    rule: 'rude',
    name: '歩行者に譲らない',
    note: '渡ろうとする人がいても止まりません',
    need: { walkers: MANY_WALKERS, tag: '歩行者を増やして比較', say: `歩行者を ${MANY_WALKERS} 人/時に変更中` },
  },
  { rule: 'broken', name: '1 台が故障', note: '環道の 1 台が動かなくなります' },
];
export const whatIf = (rule: Rule): WhatIf => WHAT_IFS.find((w) => w.rule === rule) ?? WHAT_IFS[0];

/** 入る車と歩行者の数 */
export interface Demand {
  cars: number[];
  walkers: number;
}

/** 「もしも」に要る所まで増やした交通量。足りていれば null */
export function raised(d: Demand, { need }: WhatIf): Demand | null {
  const { cars = 0, walkers = 0 } = need ?? {};
  if (Math.min(...d.cars) >= cars && d.walkers >= walkers) return null;
  return { cars: d.cars.map((v) => Math.max(v, cars)), walkers: Math.max(d.walkers, walkers) };
}

/** 交通量が当てはまる例。なければ undefined */
export const exampleOf = (d: Demand): ExampleId | undefined =>
  EXAMPLE_IDS.find((k) => EXAMPLES[k].walkers === d.walkers && EXAMPLES[k].cars.every((v, i) => v === d.cars[i]));
