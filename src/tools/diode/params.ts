/** 入力の行とメニューの項目 */
import type { DiodeKind } from '@lib/circuit/board/shapes';
import { minus } from '@lib/num/format';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { DEMOS } from './demos';
import { kindOf } from './device';

const NOTES: Record<DiodeKind, string> = {
  pn: '一方向にだけ電流が流れる',
  sb: '低い電圧で流れ始める',
  zd: '決まった電圧で逆方向にも流れる',
  ph: '光が当たると逆方向に流れる',
  vc: '電圧で静電容量が変わる',
};
export const KIND_ITEMS = (Object.keys(NOTES) as DiodeKind[]).map((v) => ({
  v,
  name: kindOf(v).name,
  note: NOTES[v],
}));
export const DEMO_ITEMS = DEMOS.map((d) => ({ v: d.id, name: d.name, note: kindOf(d.kind).name }));
/** 種類を選んだときの電源の電圧 [V]。種類の違いが見える値にする */
export const START: Record<DiodeKind, number> = { pn: 6, sb: 6, zd: -9, ph: -5, vc: -3 };

const pre = (...vs: number[]): [number, string][] => vs.map((v) => [v, minus(String(v))]),
  volt = { sign: 'any', step: 0.1, big: 1, unit: 'V' } as const,
  source = { ...volt, nm: '電源の電圧', sym: '<i>E</i>', name: '電源の電圧', sub: 'マイナスは逆方向' } as const;
export const P = {
  lux: {
    ...linDef({
      k: 'lux',
      nm: '明るさ',
      sym: '',
      name: '明るさ',
      sub: '事務所の推奨は 750 lx',
      unit: 'lx',
      sign: 'nonneg',
      min: 0,
      max: 10000,
      v: 1000,
      ph: '例 1000',
      step: 1,
      big: 100,
      pre: pre(0, 100, 500, 1000, 5000, 10000),
    }),
    lin: undefined,
    list: [0, 10, 20, 50, 100, 200, 300, 500, 700, 1000, 1500, 2000, 3000, 5000, 7000, 10000],
  },
  e: linDef({ ...source, k: 'e', min: -10, max: 10, v: 6, ph: '例 -6', pre: pre(-10, -6, 0, 0.7, 6, 10) }),
  vr: linDef({ ...source, k: 'vr', min: -10, max: 0, v: -3, ph: '例 -3', pre: pre(-10, -5, -3, -2, 0) }),
  vin: linDef({
    ...volt,
    k: 'vin',
    nm: '入力の電圧',
    sym: '',
    name: '入力の電圧',
    sub: '',
    min: 0,
    max: 15,
    v: 12,
    ph: '例 12',
    pre: pre(0, 5, 9, 12, 15),
  }),
  amp: linDef({
    ...volt,
    k: 'amp',
    nm: '入力の大きさ',
    sym: '',
    name: '入力の大きさ',
    sub: '波の中央から山までの電圧',
    min: 0,
    max: 10,
    v: 5,
    ph: '例 5',
    pre: pre(0, 0.3, 1, 5, 10),
  }),
  vt: linDef({
    ...volt,
    k: 'vt',
    nm: '選局の電圧',
    sym: '',
    name: '選局の電圧',
    sub: '',
    min: 1.5,
    max: 10,
    v: 2.3,
    ph: '例 3',
    pre: pre(2, 4, 6, 8, 10),
  }),
} satisfies Record<string, ParamDef>;
