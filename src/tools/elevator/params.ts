/** 条件の入力。階の数は 1 階を含む */
import type { Unit } from '@lib/num/parse';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import type { FlowId } from './flows';
import type { Setup } from './world';

export type PKey = 'people' | 'cars' | 'floors' | 'room';
/** 1 時間に来る人の範囲 */
export const PEOPLE = { min: 240, max: 1560, step: 60 } as const;
/** 箱の速さ [m/s] */
const SPEED = 2.5;

type Range = { min: number; max: number; step: number };
const def = (
  k: PKey,
  name: string,
  sub: string,
  unit: Unit,
  v: number,
  { min, max, step }: Range,
  pre: readonly number[],
): ParamDef & { k: PKey } => ({
  ...linDef({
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
    step,
    big: step * 5,
    sign: 'nonneg',
    notation: 'plain',
    pre: pre.map((x) => [x, String(x)]),
  }),
  k,
});

export const DEFS: readonly (ParamDef & { k: PKey })[] = [
  def(
    'people',
    '来る人数',
    '1 時間にエレベーターに乗りに来る人数です。',
    '人/時',
    1200,
    PEOPLE,
    [360, 720, 1200, 1440],
  ),
  def('cars', 'かごの台数', '1 か所に並ぶエレベーターの数です。', '', 4, { min: 2, max: 6, step: 1 }, [2, 3, 4, 6]),
  def('floors', '階の数', '1 階を含む階の数です。', '', 12, { min: 6, max: 16, step: 1 }, [6, 8, 12, 16]),
  def(
    'room',
    'かごの定員',
    '1 台に乗れる人数です。満員のかごは呼ばれても止まりません。',
    '',
    12,
    { min: 6, max: 20, step: 1 },
    [8, 12, 16, 20],
  ),
];

export const setupOf = (v: Readonly<Record<PKey, number>>, flow: FlowId): Setup => ({
  flow,
  people: v.people,
  cars: v.cars,
  floors: v.floors - 1,
  room: v.room,
  speed: SPEED,
});
