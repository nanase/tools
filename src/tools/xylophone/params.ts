/** 数値の行 */
import { outVol } from '@lib/music/play-params';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { RANGE, type Shape } from './setup';

export type ShapeKey = keyof Shape;
const row = <K extends string>(
  k: K,
  name: string,
  sub: string,
  o: Pick<ParamDef, 'unit' | 'min' | 'max' | 'v'> & { step: number; big: number },
): ParamDef & { k: K } => ({
  ...linDef({ k, nm: name, sym: '', name, sub, ph: `例 ${o.v}`, notation: 'plain', ...o }),
  k,
});
/** 板の形の行。値は、もとの板に対する割合。既定値と厚さの上限は、対象の板と楽器で変わる */
export function shapeRows(def: Shape, thickest: number): Record<ShapeKey, ParamDef & { k: ShapeKey }> {
  return {
    len: row('len', '長さ', '調律した長さに対する割合。短いほど高い音になる', {
      unit: '%',
      min: RANGE.len[0],
      max: RANGE.len[1],
      v: def.len,
      step: 1,
      big: 5,
    }),
    mid: row('mid', '中央の厚さ', 'もとの厚さに対する割合。薄く削るほど低い音になる', {
      unit: '%',
      min: RANGE.mid[0],
      max: thickest,
      v: def.mid,
      step: 1,
      big: 5,
    }),
  };
}
export const VOL0 = -12;
export const VOL = { ...outVol(VOL0), sub: 'スピーカへ出す大きさ' };
export const DIST = row('dist', '聴く位置', '楽器から聴く人までの距離（遠いほど部屋の響きが大きい）', {
  unit: 'm',
  min: 0.5,
  max: 30,
  v: 2,
  step: 0.5,
  big: 2,
});
