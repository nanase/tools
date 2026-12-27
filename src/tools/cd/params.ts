/** CD のページの入力の定義 */
import { volParam } from '@lib/audio/listen-params';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { BLUR_MAX } from './reader';
import { MINUTES } from './travel';

export type PKey = 'when' | 'warp' | 'aim' | 'off' | 'depth' | 'vol';
type Def = ParamDef & { k: PKey };
type Lin = Parameters<typeof linDef>[0];
const row = (d: Omit<Lin, 'k' | 'nm' | 'sym' | 'sign'> & { k: PKey }): Def => ({
  ...linDef({ ...d, nm: d.name, sym: '', sign: 'nonneg' }),
  k: d.k,
});

/** 初めの値。client.ts の初めの状態と同じ値から作る */
export const START = { when: 12, warp: 0.3, aim: 0, off: 0, depth: 120 } as const;

export const WHEN = row({
  k: 'when',
  name: '再生位置',
  sub: '曲は内側から外側へ記録されている',
  unit: '分',
  min: 0,
  max: MINUTES,
  v: START.when,
  ph: '例 30',
  step: 0.5,
  big: 5,
  pre: [
    [0, '0'],
    [37, '37'],
    [74, '74'],
  ],
});
export const WARP = row({
  k: 'warp',
  name: 'ディスクの反り',
  sub: 'ふちが上下に動く量。規格では上下に 0.4 mm まで認められている',
  unit: 'mm',
  min: 0,
  max: 0.4,
  v: START.warp,
  ph: '例 0.2',
  step: 0.05,
  big: 0.1,
  pre: [
    [0, '0'],
    [0.2, '0.2'],
    [0.4, '0.4'],
  ],
});
export const AIM = row({
  k: 'aim',
  name: 'ピントをずらす量',
  sub: 'レンズを合わせる位置をわざとずらす。大きくずらすと光がぼけて読めなくなる',
  unit: 'µm',
  min: 0,
  max: BLUR_MAX,
  v: START.aim,
  ph: '例 2',
  step: 0.2,
  big: 1,
  pre: [
    [0, '0'],
    [1, '1'],
    [3, '3'],
    [6, '6'],
  ],
});
export const OFF = row({
  k: 'off',
  name: 'トラックのずれ',
  sub: 'トラックの間隔は 1.6 µm で、0.8 µm ずれると隣のトラックとの中央に来る。実際はレンズが左右にも動いて追いかける',
  unit: 'µm',
  min: 0,
  max: 0.8,
  v: START.off,
  ph: '例 0.4',
  step: 0.05,
  big: 0.2,
  pre: [
    [0, '0'],
    [0.4, '0.4'],
    [0.8, '0.8'],
  ],
});
export const DEPTH = row({
  k: 'depth',
  name: 'ピットの高さ',
  sub: '樹脂の中での光の波長（約 500 nm）の 1/4 に近いと、ピットと周りから戻る光が打ち消し合う',
  unit: 'nm',
  min: 0,
  max: 260,
  v: START.depth,
  ph: '例 120',
  step: 5,
  big: 20,
  pre: [
    [0, '0'],
    [60, '60'],
    [120, '120'],
    [250, '250'],
  ],
});
export const VOL: Def = volParam(-15);

export const PARAMS: readonly Def[] = [WHEN, WARP, AIM, OFF, DEPTH, VOL];
