/** エンジンの音を鳴らすページ（エンジン・変速機・テクスチャのフィルタ）で共有する音量の数値の行と、行を作る補助 */
import { linList } from '@lib/num/eseries';
import { intMinus, type ParamDef, type ParamFormat, rangeFix, sigFormat } from '@lib/ui/param-def';

/** 一様な刻みの数値の行 */
export function lin(
  d: Omit<ParamDef, 'list' | 'lin' | 'format' | 'fix' | 'pre'> & {
    step: number;
    big: number;
    s?: number;
    pre?: ParamDef['pre'];
    format?: ParamFormat;
  },
): ParamDef {
  const f = d.format ?? sigFormat(d.unit, d.s);
  return {
    ...d,
    list: linList(d.min, d.max, d.step),
    jump: Math.max(1, Math.round(d.big / d.step)),
    notation: 'plain',
    format: f,
    fix: rangeFix(d.min, d.max, f.text as (v: number) => string, d.step),
    pre: d.pre ?? [],
  };
}
/** 音量 [dB]（0 dB で、排気口から 0.5 m の音圧 20 Pa をフルスケールにする。既定値は楽器のページと同じ −10 dB） */
export const VOL: ParamDef = lin({
  k: 'vol',
  nm: '音量',
  sym: '',
  name: '音量',
  sub: 'スピーカへ出す大きさ。0 dB で、排気口から 0.5 m の音圧 20 Pa（120 dB）をフルスケールにする。大きすぎるときは割れないように抑える',
  unit: 'dB',
  min: -60,
  max: 20,
  v: -12,
  ph: '例 −20',
  step: 1,
  big: 6,
  sign: 'any',
  format: { input: intMinus, step: intMinus, text: (v) => `${intMinus(v)} dB` },
});
