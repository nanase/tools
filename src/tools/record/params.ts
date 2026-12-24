/** レコードのページの入力の定義 */
import { linDef, type ParamDef } from '@lib/ui/param-def';
import type { Sides } from './groove';

export type PKey = 'pos' | 'vol';
export const POS: ParamDef = linDef({
  k: 'pos',
  nm: '針を下ろす位置',
  sym: '',
  name: '針を下ろす位置',
  sub: 'レコードの中心からの距離。内側ほど溝が遅く流れる',
  unit: 'mm',
  min: 62,
  max: 146,
  v: 146,
  ph: '例 100',
  step: 1,
  big: 10,
  pre: [
    [62, '最も内側'],
    [100, '中ほど'],
    [146, '最も外側'],
  ],
});
export const VOL: ParamDef = linDef({
  k: 'vol',
  nm: '音量',
  sym: '',
  name: '音量',
  sub: 'スピーカーから出す音の大きさ',
  unit: 'dB',
  min: -40,
  max: 0,
  v: -15,
  ph: '例 -20',
  step: 1,
  big: 6,
  sign: 'any',
});

/** 針先の形。溝に沿う向きと、溝を横切る向きの丸みの半径 [µm]。note はメニューに出す説明 */
export interface Tip {
  name: string;
  note: string;
  along: number;
  across: number;
}
export type TipId = 'cone' | 'oval' | 'line';
export const TIPS: Record<TipId, Tip> = {
  cone: { name: '丸針', note: '溝に沿う向きの丸みが半径 18 µm', along: 18, across: 18 },
  oval: { name: '楕円針', note: '溝に沿う向きの丸みが半径 8 µm', along: 8, across: 18 },
  line: { name: 'ラインコンタクト針', note: '半径 5 µm。細かい波まで読み取れる', along: 5, across: 18 },
};

/** 左右の壁に刻む音。note はメニューに出す説明、say は溝の図に出す説明で、mono は左右が同じ音のとき */
export interface Pan {
  name: string;
  note: string;
  sides: Sides;
  say: string;
  mono?: string;
}
export type PanId = 'st' | 'l' | 'r' | 'inv';
export const PANS: Record<PanId, Pan> = {
  st: {
    name: '両方',
    note: '内周側に左の音、外周側に右の音',
    sides: [1, 1],
    say: '溝が主に横へ揺れる',
    mono: '溝が横へ揺れる',
  },
  l: { name: '左だけ', note: '内周側の壁だけに刻む', sides: [1, 0], say: '左の壁だけが揺れる' },
  r: { name: '右だけ', note: '外周側の壁だけに刻む', sides: [0, 1], say: '右の壁だけが揺れる' },
  inv: { name: '逆向き', note: '右の音の向きを逆にして刻む', sides: [1, -1], say: '溝の深さが変わる' },
};
