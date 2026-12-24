/** パラメータの行 */
import { outVol } from '@lib/music/play-params';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { TONE, type Tone } from './tooth';
import { REV_MAX, REV_MIN } from './work';

const row = <K extends string>(
  k: K,
  name: string,
  sub: string,
  o: Pick<ParamDef, 'min' | 'max' | 'v'> & {
    unit?: ParamDef['unit'];
    pre?: [number, string][];
    step?: number;
    big?: number;
    sign?: ParamDef['sign'];
  },
): ParamDef & { k: K } => ({
  ...linDef({
    k,
    nm: name,
    sym: '',
    name,
    sub,
    ph: `例 ${o.v}`,
    notation: 'plain',
    step: 1,
    big: 4,
    pre: [],
    ...o,
    unit: o.unit ?? '',
  }),
  k,
});
export const VOL = { ...outVol(-19), sub: 'スピーカへ出す大きさ' };
export const REV = row('rev', '1 周の時間', '羽根の空気抵抗で決まる速さ', {
  unit: '秒',
  min: REV_MIN,
  max: REV_MAX,
  v: 24,
  pre: [
    [18, '18'],
    [24, '24'],
    [40, '40'],
  ],
});
export const FROM = row('from', '始まりの小節', '円筒に入れる最初の小節', { min: 1, max: 999, v: 1 });
export const BARS = row('bars', '小節の数', '円筒 1 周に入れる長さ。多いほど、入らない音が増える', {
  min: 1,
  max: 999,
  v: 8,
});
/** 音色の行。既定値は tooth.ts の TONE */
export type ToneKey = Exclude<keyof Tone, 'box'> | 'skew';
const tone = (
  k: Exclude<ToneKey, 'skew'>,
  name: string,
  sub: string,
  o: Omit<Parameters<typeof row>[3], 'v'>,
): ParamDef & { k: ToneKey } => row(k, name, sub, { ...o, v: TONE[k] });
export const TOOTH: readonly (ParamDef & { k: ToneKey })[] = [
  tone('thick', '歯の厚み', '厚い歯ほど金属的な響きが弱くなり、澄んだ音に近づく', {
    unit: 'mm',
    min: 0.25,
    max: 0.5,
    step: 0.01,
    big: 0.05,
  }),
  tone('at', 'ピンが当たる位置', '歯の先からの距離。高い振動の混じり方が変わる', {
    unit: 'mm',
    min: 0,
    max: 3,
    step: 0.1,
    big: 0.5,
    sign: 'nonneg',
  }),
  tone('high', '高い振動の強さ', 'はじいた直後に混じる金属的な響き。0 が標準の強さ', {
    unit: 'dB',
    min: -20,
    max: 40,
    big: 5,
    sign: 'any',
  }),
  tone('ring', '余韻の長さ', '標準の長さに対する割合', { unit: '%', min: 20, max: 250, step: 5, big: 25 }),
  tone('beat', 'うなりの深さ', '余韻の強弱の揺れの幅', {
    unit: '%',
    min: 0,
    max: 100,
    step: 2,
    big: 10,
    sign: 'nonneg',
  }),
  tone('rate', 'うなりの速さ', '1000 Hz の歯が 1 秒に揺れる回数。高い歯ほど速い', {
    unit: '回/秒',
    min: 0.1,
    max: 8,
    step: 0.1,
    big: 1,
  }),
  tone('click', 'ピンの音', 'ピンが歯を離す瞬間の短い音。0 が標準の大きさ', {
    unit: 'dB',
    min: -40,
    max: 18,
    big: 6,
    sign: 'any',
  }),
  row('skew', '調律のずれ', '歯ごとに音の高さを少しずらす。値はずれの最大', {
    unit: 'セント',
    min: 0,
    max: 50,
    v: 0,
    big: 10,
    sign: 'nonneg',
  }),
];
export const BOX: readonly (ParamDef & { k: ToneKey })[] = [
  tone('size', '箱の大きさ', '大きい箱ほど低い音で響く', { unit: '%', min: 50, max: 200, step: 5, big: 25 }),
  tone('body', '箱の響きの強さ', '0 % で箱なし、100 % で標準の箱と同じ', {
    unit: '%',
    min: 0,
    max: 150,
    step: 5,
    big: 25,
    sign: 'nonneg',
  }),
];
export const DIST = row('dist', '聴く位置', 'オルゴールから聴く人までの距離（遠いほど部屋の響きが大きい）', {
  unit: 'm',
  min: 0.5,
  max: 30,
  v: 1,
  step: 0.5,
  big: 2,
});
