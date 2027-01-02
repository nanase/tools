/** 入力欄の定義と、選択肢 */
import { minus } from '@lib/num/format';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { DEMOS, type DemoId } from './demos';
import { REALS } from './opened';

const pre = (...vs: number[]): [number, string][] => vs.map((v) => [v, minus(String(v))]);
/** 決まった抵抗値だけを選ぶ欄 */
const ohm = (k: string, vs: readonly number[], v: number, sym = '<i>R</i>'): ParamDef => ({
  ...linDef({
    k,
    nm: '抵抗値',
    sym,
    name: '抵抗値',
    sub: '',
    unit: 'Ω',
    min: vs[0],
    max: vs.at(-1) as number,
    v,
    ph: `例 ${v}`,
    step: 1,
    big: 10,
    pre: [],
  }),
  lin: undefined,
  list: vs,
  log: true,
  snap: true,
  format: { input: (x) => (x >= 1000 ? `${x / 1000} k` : `${x}`) },
});
/** 0〜100 % の欄に共通の値 */
const percent = {
  sym: '',
  sub: '',
  unit: '%',
  min: 0,
  sign: 'nonneg',
  max: 100,
  ph: '例 50',
  step: 1,
  big: 10,
  pre: pre(0, 50, 100),
} as const;
const DIVIDE = [1000, 1800, 2200, 3300, 4700, 10000];

/** 保存する欄: 中を見る（e・r）と回路例 */
export const SET = {
  e: linDef({
    k: 'e',
    nm: '電源の電圧',
    sym: '<i>E</i>',
    name: '電源の電圧',
    sub: '',
    unit: 'V',
    min: 0,
    sign: 'nonneg',
    max: 10,
    v: 5,
    ph: '例 5',
    step: 0.5,
    big: 1,
    pre: pre(0, 2, 5, 10),
  }),
  r: ohm('r', [150, 220, 330, 470, 1000], 220),
  led: ohm('led', [150, 220, 330, 470, 680, 1000], 330),
  r1: ohm('r1', DIVIDE, 1800, '<i>R</i><sub>1</sub>'),
  r2: ohm('r2', DIVIDE, 3300, '<i>R</i><sub>2</sub>'),
  rs: ohm('rs', [0.05, 0.1, 0.2], 0.1),
  vol: linDef({ ...percent, k: 'vol', nm: 'つまみの位置', name: 'つまみの位置', v: 60 }),
  temp: linDef({
    k: 'temp',
    nm: '温度',
    sym: '<i>T</i>',
    name: '温度',
    sub: '',
    unit: '°C',
    min: -10,
    sign: 'any',
    max: 60,
    v: 25,
    ph: '例 25',
    step: 1,
    big: 5,
    pre: pre(-10, 0, 25, 60),
  }),
} satisfies Record<string, ParamDef>;
/** 種類と構造。保存しない */
export const OPEN = linDef({ ...percent, k: 'open', nm: '分解の程度', name: '分解の程度', v: 0 });

/** 「中を見る」と、回路例ごとに出す行 */
export const IN_ROWS: readonly string[] = ['e', 'r'];
export const DEMO_ROWS: Record<DemoId, readonly string[]> = {
  led: ['led'],
  divide: ['r1', 'r2'],
  pull: ['has'],
  shunt: ['n', 'rs'],
  volume: ['vol'],
  ntc: ['temp'],
};
/** すべての行 */
export const ROWS: readonly string[] = [...Object.keys(SET), 'has', 'n', 'open'];

export const DEMO_ITEMS = DEMOS.map((d) => ({ v: d.id, name: d.name, note: d.note }));
export const REAL_ITEMS = REALS.map((d) => ({ v: d.id, name: d.name, note: d.note }));
