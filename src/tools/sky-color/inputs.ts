/** 条件の行の定義 */
import { minus } from '@lib/num/format';
import { type ParamDef, type ParamFormat, sigText } from '@lib/ui/param-def';

const f = (u: string): ParamFormat => {
  const n = (v: number) => minus(sigText(v, 3));
  return { input: n, step: n, view: (v) => `${n(v)}${u}`, text: (v) => `${n(v)}${u}` };
};
const D = { sign: 'nonneg', notation: 'plain', sym: '' } as const;
export const AIR: ParamDef = {
  ...D,
  k: 'air',
  nm: '空気',
  name: '空気の量',
  sub: '地面の気圧',
  unit: '',
  min: 0,
  max: 10,
  v: 1,
  ph: '例 6',
  pre: [
    [0, '0 倍', '空気がない'],
    [1, '1 倍', 'いまの量'],
    [3, '3 倍'],
    [6, '6 倍'],
    [10, '10 倍'],
  ],
  lin: { step: 0.1, big: 1 },
  format: f(' 倍'),
};
export const TAU: ParamDef = {
  ...D,
  k: 'tau',
  nm: 'ちり',
  name: 'ちりの量',
  sub: '光学的深さ（550 nm）',
  unit: '',
  min: 0,
  max: 3,
  v: 0.06,
  ph: '例 0.5',
  pre: [
    [0, '0', 'ちりがない'],
    [0.06, '0.06', '澄んだ日'],
    [0.3, '0.3', 'かすんだ日'],
    [0.6, '0.6', 'ふだんの火星'],
    [1.2, '1.2', '濃い黄砂'],
  ],
  lin: { step: 0.02, big: 0.2 },
  format: f(''),
};
export const OZ: ParamDef = {
  ...D,
  k: 'oz',
  nm: 'オゾン',
  name: 'オゾンの量',
  sub: 'ドブソン単位（DU）',
  unit: '',
  min: 0,
  max: 900,
  v: 300,
  ph: '例 300',
  pre: [
    [0, '0 DU', 'オゾンがない'],
    [300, '300 DU', 'いまの平均'],
    [900, '900 DU'],
  ],
  lin: { step: 10, big: 100 },
  format: f(' DU'),
};
export const EYE: ParamDef = {
  ...D,
  k: 'eye',
  nm: '目の高さ',
  name: '目の高さ',
  sub: '海面からの高さ',
  unit: '',
  min: 0.05,
  max: 400,
  v: 0.05,
  ph: '例 3.8',
  pre: [
    [0.05, '0.05 km', '海辺の丘'],
    [3.8, '3.8 km', '富士山の頂上'],
    [11, '11 km', '飛行機'],
    [40, '40 km', '成層圏の気球'],
    [400, '400 km', '宇宙ステーション'],
  ],
  list: [0.05, 0.1, 0.2, 0.5, 1, 1.5, 2, 2.5, 3, 3.8, 5, 6, 7, 8, 8.8, 10, 11, 13, 16, 20, 25, 30, 35, 40, 400],
  log: true,
  format: f(' km'),
};
