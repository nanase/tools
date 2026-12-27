/** 条件の行と、名前を付けた条件 */
import { type ParamDef, unitFormat } from '@lib/ui/param-def';
import type { Rule } from './rule';

export type Key = 'n' | 'k' | 'm' | 'q' | 'a' | 'b';
/** 扉の数の上限 */
export const N_MAX = 100;
/** 当たりの数と開ける扉の数の上限（扉が N_MAX 枚のとき） */
export const REST_MAX = N_MAX - 2;

const row = (
  k: Key,
  name: string,
  unit: '枚' | '%',
  [min, max, v]: readonly [number, number, number],
  sub = '',
  pre: ParamDef['pre'] = [],
): ParamDef => ({
  k,
  nm: name,
  sym: '',
  name,
  sub,
  unit,
  min,
  max,
  v,
  ph: `例 ${v}`,
  pre,
  lin: { step: 1, big: unit === '%' ? 10 : 5 },
  snap: true,
  notation: 'plain',
  sign: 'nonneg',
  inputmode: 'decimal',
  format: unitFormat(String, unit),
});
/** 途中で改行しないようにする（文字の間に、改行を止める幅のない文字を入れる） */
const unbroken = (s: string): string => [...s].join('\u2060');
const HALVES: ParamDef['pre'] = [
  [0, '0'],
  [50, '50'],
  [100, '100'],
];
export const PARAMS: readonly ParamDef[] = [
  row('n', '扉の数', '枚', [3, N_MAX, 3], '', [
    [3, '3'],
    [4, '4'],
    [10, '10'],
    [100, '100'],
  ]),
  row('k', '当たりの数', '枚', [1, REST_MAX, 1], '残りはすべてはずれです。'),
  row('m', '開ける扉の数', '枚', [1, REST_MAX, 1], '司会者が開ける扉の数です。選ばれた扉は開けません。'),
  row(
    'q',
    '無作為に開ける割合',
    '%',
    [0, 100, 0],
    '司会者が当たりを避けずに開ける割合です。当たりの場所を知らない司会者なら 100% になります。',
    HALVES,
  ),
  row(
    'a',
    `交換の提案${unbroken('（最初が当たり）')}`,
    '%',
    [0, 100, 100],
    '最初に当たりを選んだとき、司会者が交換を提案する割合です。提案しないときは選んだ扉をそのまま開けます。',
    HALVES,
  ),
  row(
    'b',
    `交換の提案${unbroken('（最初がはずれ）')}`,
    '%',
    [0, 100, 100],
    '最初にはずれを選んだとき、司会者が交換を提案する割合です。提案しないときは選んだ扉をそのまま開けます。',
    HALVES,
  ),
];
/** 地図の軸に出す名前と単位 */
export const AXES: Readonly<Record<Key, readonly [name: string, unit: '枚' | '%']>> = {
  n: ['扉の数', '枚'],
  k: ['当たりの数', '枚'],
  m: ['開ける扉の数', '枚'],
  q: ['無作為に開ける割合', '%'],
  a: ['交換の提案（最初が当たり）', '%'],
  b: ['交換の提案（最初がはずれ）', '%'],
};
export const KEYS = Object.keys(AXES) as Key[];

/** 行の値（割合は %）。Rule では 0〜1 にする */
export type Values = Readonly<Record<Key, number>>;
export const toRule = (v: Values, lose: boolean): Rule => ({
  n: v.n,
  k: v.k,
  m: v.m,
  q: v.q / 100,
  a: v.a / 100,
  b: v.b / 100,
  lose,
});

export interface Preset {
  id: string;
  /** 選択肢の名前と、地図に書く名前 */
  name: string;
  short: string;
  /** 舞台の得点板に出す名前 */
  host: string;
  /** 選択肢の下に出す説明 */
  tip: string;
  v: Values;
}
const set = (n: number, k: number, m: number, q: number, a: number, b: number): Values => ({ n, k, m, q, a, b });
/** 名前を付けた条件。初めの 1 つが元の問題 */
export const PRESETS: readonly Preset[] = [
  {
    id: 'std',
    name: '元の問題と同じ司会者',
    short: '元の問題',
    host: '元の問題と同じ司会者',
    tip: 'はずれの扉を必ず開け、交換を必ず提案する',
    v: set(3, 1, 1, 0, 100, 100),
  },
  {
    id: 'many',
    name: '扉 100 枚',
    short: '扉 100 枚',
    host: '扉 100 枚',
    tip: '100 枚のうち 98 枚のはずれを開け、2 枚だけ残す',
    v: set(100, 1, 98, 0, 100, 100),
  },
  {
    id: 'one',
    name: '10 枚のうち 1 枚を開ける',
    short: '10 枚のうち 1 枚を開ける',
    host: '扉 10 枚',
    tip: '10 枚のうち、はずれを 1 枚だけ開ける',
    v: set(10, 1, 1, 0, 100, 100),
  },
  {
    id: 'blind',
    name: '当たりを知らない',
    short: '当たりを知らない',
    host: '当たりを知らない司会者',
    tip: '当たりの場所を知らず、扉を無作為に開ける',
    v: set(3, 1, 1, 100, 100, 100),
  },
  {
    id: 'evil',
    name: '意地悪',
    short: '意地悪',
    host: '意地悪な司会者',
    tip: '最初に当たりを選んだときだけ、交換を提案する',
    v: set(3, 1, 1, 0, 100, 0),
  },
  {
    id: 'kind',
    name: '親切',
    short: '親切',
    host: '親切な司会者',
    tip: '最初にはずれを選んだときだけ、交換を提案する',
    v: set(3, 1, 1, 0, 0, 100),
  },
  {
    id: 'trick',
    name: '駆け引き',
    short: '駆け引き',
    host: '駆け引きをする司会者',
    tip: '最初がはずれのときは 2 回に 1 回だけ提案する',
    v: set(3, 1, 1, 0, 100, 50),
  },
];
export const presetAt = (v: Values): Preset | undefined => PRESETS.find((p) => KEYS.every((k) => p.v[k] === v[k]));
