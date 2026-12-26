/** 「音色と伴奏」の行 */
import { outVol } from '@lib/music/play-params';
import type { ChoiceList } from '@lib/ui/choice';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { VOICES } from './tone';

export const VOL = { ...outVol(-18), sub: 'スピーカへ出す大きさ' };
export const VIB: ParamDef & { k: 'vib' } = {
  ...linDef({
    k: 'vib',
    nm: 'ビブラート',
    sym: '',
    name: 'ビブラート',
    sub: '音を伸ばすと右手が細かく揺れ、音の高さが上下する。値は揺れの片側の幅',
    unit: 'セント',
    min: 0,
    max: 60,
    v: 0,
    ph: '例 25',
    notation: 'plain',
    step: 1,
    big: 5,
    sign: 'nonneg',
    pre: [
      [0, 'なし'],
      [15, '浅い'],
      [30, 'ふつう'],
      [50, '深い'],
    ],
  }),
  k: 'vib',
};
export const VOICE: ChoiceList = VOICES.map((v) => [v.id, v.name, v.sub] as const);
export const BACK: ChoiceList = [
  ['none', 'なし'],
  ['drone', '持続音', '主音と 5 度の音を伸ばし続ける'],
  ['chord', '和音', '次の音へ進むと、旋律に合う和音に替わる'],
];
/**
 * 映像の下のオシロスコープ。横の長さ [s] と、目盛りの間隔 [s]。
 * いちばん低い音（自由に弾くときの左の端、約 185 Hz）でも 2 周期が入る
 */
export const SCOPE = { span: 0.012, div: 0.002 };
