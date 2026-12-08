/** エンジンの音を鳴らすページ（エンジン・変速機・テクスチャのフィルタ）で共有する音量の数値の行と、行を作る補助 */
import { linList } from '@lib/num/eseries';
import { minus } from '@lib/num/format';
import type { ParamDef, ParamFormat } from '@lib/ui/param-def';

/** 有効数字 s 桁、負はマイナス記号 */
const sig = (v: number, s = 4): string => minus(String(Number(v.toPrecision(s))));
const fmtU = (u: string, s = 4): ParamFormat => ({
  input: (v) => sig(v, s),
  step: (v) => sig(v, s),
  text: (v) => `${sig(v, s)} ${u}`,
});
/** 範囲外を丸め、刻みにそろえる */
const clamp =
  (min: number, max: number, text: (v: number) => string, step?: number) =>
  (v: number): readonly [number, string] => {
    const w = step ? Number((Math.round(v / step) * step).toFixed(6)) : v;
    if (w < min) return [min, `${text(v)} は範囲外のため下限 ${text(min)} にしました`];
    if (w > max) return [max, `${text(v)} は範囲外のため上限 ${text(max)} にしました`];
    return [w, ''];
  };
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
  const f = d.format ?? fmtU(d.unit, d.s);
  return {
    ...d,
    list: linList(d.min, d.max, d.step),
    jump: Math.max(1, Math.round(d.big / d.step)),
    notation: 'plain',
    format: f,
    fix: clamp(d.min, d.max, f.text as (v: number) => string, d.step),
    pre: d.pre ?? [],
  };
}
export const dbIn = (v: number) => minus(String(Math.round(v)));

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
  format: { input: dbIn, step: dbIn, text: (v) => `${dbIn(v)} dB` },
});
