/** 音量の数値の行（ParamRow と ParamGroup で使う）。FM音源とノイズのページで使う */
import { linList } from '@lib/num/eseries';
import { minus } from '@lib/num/format';
import type { ParamDef, ParamFormat } from '@lib/ui/param-def';

/** dB: 整数（JJY のページの音量と同じ表記） */
const dbIn = (v: number): string => minus(String(Math.round(v)));
const DB: ParamFormat = { input: dbIn, step: (v) => (v > 0 ? '+' : '') + dbIn(v), text: (v) => `${dbIn(v)} dB` };

export const VOL: ParamDef & { k: 'vol' } = {
  k: 'vol',
  nm: 'A',
  sym: '<i>A</i>',
  name: '音量',
  sub: 'スピーカへ出す大きさ（0 dB = 波形と同じ大きさ）',
  unit: 'dB',
  min: -60,
  max: 0,
  v: -26,
  ph: '例 −20',
  list: linList(-60, 0, 1),
  jump: 6,
  sign: 'any',
  format: DB,
  fix: (v) => {
    const c = Math.min(0, Math.max(-60, v)),
      w = Math.round(c);
    return [w, c === v ? '' : `${dbIn(v)} dB は範囲外のため${w === 0 ? '上限' : '下限'} ${dbIn(w)} dB にしました`];
  },
  bad: '読めない値です（例 −6・−20）',
  pre: [],
};
