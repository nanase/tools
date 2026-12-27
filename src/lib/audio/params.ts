/** 音量の数値の行（ParamRow と ParamGroup で使う）。FM音源とノイズのページで使う */
import { linList } from '@lib/num/eseries';
import { intMinus as dbIn, type ParamDef, type ParamFormat } from '@lib/ui/param-def';

const DB: ParamFormat = { input: dbIn, step: (v) => (v > 0 ? '+' : '') + dbIn(v), text: (v) => `${dbIn(v)} dB` };

export const VOL: ParamDef & { k: 'vol' } = {
  k: 'vol',
  nm: 'A',
  sym: '<i>A</i>',
  name: '音量',
  sub: 'スピーカの出力レベル（0 dB で波形と同じ大きさ）',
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
    return [w, c === v ? '' : `${dbIn(v)} dB は範囲外のため${w === 0 ? '上限' : '下限'} ${dbIn(w)} dB にしました。`];
  },
  bad: '数値を入力してください（例: −6・−20）。',
  pre: [],
};
