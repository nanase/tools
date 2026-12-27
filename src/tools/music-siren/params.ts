/** パラメータの行 */
import { outVol } from '@lib/music/play-params';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { RPS, TONES } from './spec';

const row = (
  k: string,
  name: string,
  sub: string,
  o: Pick<ParamDef, 'unit' | 'min' | 'max' | 'v'> & { pre?: [number, string][]; step?: number; big?: number },
): ParamDef => linDef({ k, nm: name, sym: '', name, sub, ph: `例 ${o.v}`, notation: 'plain', step: 1, big: 4, ...o });

export const VOL = { ...outVol(-14), sub: 'スピーカへの出力レベル' };
export const RATE = row('rps', '回転数', '1 秒に回る回数', {
  unit: '回/秒',
  min: 1,
  max: 85,
  v: RPS.music,
  step: 0.5,
  big: 5,
  pre: [
    [10, '10'],
    [27.5, '27.5'],
    [55, '55'],
  ],
});
/** ダイアフォンのときに、回転数の代わりに出す行 */
export const STROKE = row('stroke', 'ピストンの往復', '1 秒に往復する回数。溝は 1 往復に 1 回重なる', {
  unit: '回/秒',
  min: 20,
  max: 500,
  v: RPS.piston,
  step: 5,
  big: 50,
});
export const HOLE = row('hole', '穴の数', '筒の 1 周に並ぶ穴の数', { unit: '個', min: 1, max: 40, v: TONES[2].n });
/** これ以下は、機械のそばの音として鳴らす [m] */
export const NEAR = 50;
export const DIST = row('dist', '聞き手の位置', 'サイレンから聞き手までの距離', {
  unit: 'm',
  min: NEAR,
  max: 8000,
  v: NEAR,
  step: 50,
  big: 500,
  pre: [
    [1000, '1 km'],
    [4000, '4 km'],
  ],
});
