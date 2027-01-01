/** 入力欄の定義と、選択肢 */
import { minus } from '@lib/num/format';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { DEMOS, type DemoId } from './demos';
import { capText } from './format';
import { REALS } from './opened';

const pre = (...vs: number[]): [number, string][] => vs.map((v) => [v, minus(String(v))]);
/** 決まった値だけを選ぶ */
const only = (d: ParamDef, vs: readonly number[]): ParamDef => ({
  ...d,
  lin: undefined,
  list: vs,
  log: true,
  snap: true,
});
/** 0〜100 % の欄に共通の値 */
const percent = { sym: '', sub: '', unit: '%', max: 100, step: 1 } as const;

/** 中を見る */
export const INSIDE = {
  area: linDef({
    ...percent,
    k: 'area',
    nm: '極板の面積',
    name: '極板の面積',
    min: 50,
    v: 75,
    ph: '例 100',
    big: 5,
    pre: pre(50, 75, 100),
  }),
  gap: linDef({
    ...percent,
    k: 'gap',
    nm: '極板の間隔',
    name: '極板の間隔',
    min: 50,
    v: 75,
    ph: '例 100',
    big: 5,
    pre: pre(50, 75, 100),
  }),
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
    v: 10,
    ph: '例 5',
    step: 0.5,
    big: 1,
    pre: pre(0, 2, 5, 10),
  }),
  f: only(
    linDef({
      k: 'f',
      nm: '周波数',
      sym: '<i>f</i>',
      name: '周波数',
      sub: '1 秒間に波が繰り返す回数',
      unit: 'Hz',
      min: 0.1,
      max: 2,
      v: 0.5,
      ph: '例 1',
      step: 0.1,
      big: 0.5,
      pre: [],
    }),
    [0.1, 0.2, 0.5, 1, 2],
  ),
  r: only(
    linDef({
      k: 'r',
      nm: '抵抗',
      sym: '<i>R</i>',
      name: '抵抗',
      sub: '大きいほど充電と放電に時間がかかる',
      unit: 'Ω',
      min: 330,
      max: 2200,
      v: 330,
      ph: '例 330',
      step: 1,
      big: 10,
      pre: [],
    }),
    [330, 470, 680, 1000, 2200],
  ),
} satisfies Record<string, ParamDef>;

/** 種類と構造 */
export const OPEN = linDef({
  ...percent,
  k: 'open',
  nm: '分解の程度',
  name: '分解の程度',
  min: 0,
  sign: 'nonneg',
  v: 0,
  ph: '例 50',
  big: 10,
  pre: pre(0, 50, 100),
});

/** µF の値を F にする。掛け算の端数を出さないように、文字列から作る */
const farad = (u: number): number => Number(`${u}e-6`);
/** F の値を µF にする */
export const micro = (v: number): number => Number((v * 1e6).toPrecision(6));
/** 1000 µF 以上も mF にせず、図の表示とそろえる */
const capIn = (v: number): string => (v ? `${Number((v * 1e6).toPrecision(4))} µ` : '0');
/** 回路例ごとの静電容量 */
const capDef = (id: DemoId, vs: readonly number[], v: number): ParamDef => ({
  k: `c-${id}`,
  nm: '静電容量',
  sym: '<i>C</i>',
  name: '静電容量',
  sub: '電圧 1 V あたりに蓄えられる電荷の量',
  unit: 'F',
  min: farad(vs[0]),
  max: farad(vs.at(-1) as number),
  v: farad(v),
  ph: `例 ${v}u`,
  pre: [],
  list: vs.map(farad),
  log: true,
  snap: true,
  format: { input: capIn, text: (x) => capText(Number((x * 1e6).toPrecision(4))) },
});
export const CAPS = Object.fromEntries(DEMOS.map((d) => [d.id, capDef(d.id, d.caps, d.c0)])) as Record<
  DemoId,
  ParamDef
>;

export const DEMO_ITEMS = DEMOS.map((d) => ({ v: d.id, name: d.name, note: d.note }));
export const REAL_ITEMS = REALS.map((d) => ({ v: d.id, name: d.name, note: d.note }));
