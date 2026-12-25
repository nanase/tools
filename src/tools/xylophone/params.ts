/** 数値の行 */
import { outVol } from '@lib/music/play-params';
import { linDef, type ParamDef } from '@lib/ui/param-def';

export type ShapeKey = 'len' | 'mid';
const row = <K extends string>(
  k: K,
  name: string,
  sub: string,
  o: Pick<ParamDef, 'unit' | 'min' | 'max' | 'v'> & { step: number; big: number },
): ParamDef & { k: K } => ({
  ...linDef({ k, nm: name, sym: '', name, sub, ph: `例 ${o.v}`, notation: 'plain', ...o }),
  k,
});
/** 板の形の行。範囲と既定値は板ごとに違うので、選んだ板に合わせて作り直す（shapeRows） */
export function shapeRows(len: number, mid: number, thick: number): Record<ShapeKey, ParamDef & { k: ShapeKey }> {
  return {
    len: row('len', '長さ', '短いほど高い音になる', {
      unit: 'mm',
      min: Math.round(len * 0.7),
      max: Math.round(len * 1.3),
      v: Math.round(len),
      step: 1,
      big: 10,
    }),
    mid: row('mid', '中央の厚さ', '薄く削るほど低い音になる', {
      unit: 'mm',
      min: Math.max(2, Math.round(mid * 6) / 10),
      max: Math.round(thick * 10) / 10,
      v: Math.round(mid * 10) / 10,
      step: 0.1,
      big: 1,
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
