/** 条件の行: データの数・横軸の右端・計算の速さ・制限時間 */
import { type ParamDef, rangeFix } from '@lib/ui/param-def';

export const N_MAX = 1e6;
const comma = (v: number): string => v.toLocaleString('en-US');
/** 桁ごとに ms を並べた、lo〜hi の値の並び */
const decades = (lo: number, hi: number, ms: readonly number[]): number[] => {
  const a = new Set<number>();
  for (let p = 1; p <= hi; p *= 10)
    for (const m of ms) {
      const v = Math.round(m * p);
      if (v >= lo && v <= hi) a.add(v);
    }
  return [...a].sort((x, y) => x - y);
};
const base = {
  sub: '',
  unit: '',
  notation: 'plain',
  inputmode: 'decimal',
  log: true,
  pre: [],
} satisfies Partial<ParamDef>;
const count = { input: String, view: comma, step: comma, text: comma };

const N_DEF: ParamDef = {
  ...base,
  k: 'n',
  nm: 'n',
  sym: '<i>n</i>',
  name: 'データの数',
  min: 2,
  max: N_MAX,
  v: 20,
  ph: '例 100',
  list: decades(2, N_MAX, [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9]),
  jump: 11,
  fix: rangeFix(2, N_MAX, comma, 1),
  format: count,
};
/** 横軸の右端の選べる値。n が今の右端を超えたときも、ここから選び直す */
export const SPANS: readonly number[] = decades(10, N_MAX, [1, 2, 5]);
const SPAN_DEF: ParamDef = {
  ...base,
  k: 'nmax',
  nm: '横軸の右端',
  sym: '',
  name: '横軸の右端',
  min: 10,
  max: N_MAX,
  v: 100,
  ph: '例 1000',
  list: SPANS,
  jump: 3,
  fix: rangeFix(10, N_MAX, comma, 1),
  format: count,
  pre: [10, 100, 1000, 10000, N_MAX].map((v) => [v, comma(v)]),
};

/** 値ごとに決まった名前を出す行 */
const named = (
  list: readonly (readonly [number, string])[],
): Pick<ParamDef, 'list' | 'snap' | 'format' | 'min' | 'max'> => {
  const name = (v: number): string => list.find(([q]) => q === v)?.[1] ?? comma(v);
  return {
    list: list.map(([v]) => v),
    snap: true,
    min: list[0][0],
    max: list[list.length - 1][0],
    format: { input: String, view: name, step: name, text: name },
  };
};
const RATE_DEF: ParamDef = {
  ...base,
  ...named([
    [1e6, '100 万'],
    [1e7, '1000 万'],
    [1e8, '1 億'],
    [1e9, '10 億'],
    [1e10, '100 億'],
    [1e11, '1000 億'],
    [1e12, '1 兆'],
  ]),
  k: 'rate',
  nm: '計算の速さ',
  sym: '',
  name: '計算の速さ',
  sub: '1 秒に実行できるステップの数',
  unit: '/秒',
  v: 1e9,
  ph: '例 1e9',
};
const LIMITS: readonly (readonly [number, string])[] = [
  [0.001, '1 ms'],
  [0.01, '10 ms'],
  [0.1, '100 ms'],
  [1, '1 秒'],
  [10, '10 秒'],
  [60, '1 分'],
  [3600, '1 時間'],
  [86400, '1 日'],
  [31557600, '1 年'],
];
/** 制限時間 [s] の名前 */
export const limitName = (s: number): string => LIMITS.find(([q]) => q === s)?.[1] ?? `${s} 秒`;
const LIMIT_DEF: ParamDef = {
  ...base,
  ...named(LIMITS),
  k: 'limit',
  nm: '制限時間',
  sym: '',
  name: '制限時間',
  sub: '入力するときの単位は秒',
  v: 1,
  ph: '例 60',
};
export type ParamKey = 'n' | 'nmax' | 'rate' | 'limit';
export const PARAMS: readonly ParamDef[] = [N_DEF, SPAN_DEF, RATE_DEF, LIMIT_DEF];
