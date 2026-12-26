import { volParam } from '@lib/audio/listen-params';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import type { Method } from './codec';

export const METHODS = [
  ['auto', '自動', 'ブロックごとに短くなるものを選ぶ'],
  ['f0', '使わない'],
  ['f1', '1 個', '直前と同じ値'],
  ['f2', '2 個', '直前の 2 個を結ぶ直線の先'],
  ['f3', '3 個', '直前の 3 個を通る曲線の先'],
  ['f4', '4 個', '直前の 4 個を通る曲線の先'],
  ['l8', '8 個', '音に合わせて計算した係数'],
  ['l12', '12 個', '音に合わせて計算した係数'],
  ['l32', '32 個', '音に合わせて計算した係数'],
] as const;
export type MethodId = (typeof METHODS)[number][0];
export const methodOf = (k: string): Method =>
  k === 'auto' ? { kind: 'auto' } : { kind: k[0] === 'f' ? 'fixed' : 'lpc', order: Number(k.slice(1)) };
export const BLOCKS = [
  ['256', '256'],
  ['1024', '1024'],
  ['4096', '4096'],
  ['16384', '16384'],
] as const;
export const GAIN: ParamDef & { k: 'gain' } = {
  ...linDef({
    k: 'gain', nm: '圧縮前の音量', sym: '', name: '圧縮前の音量', sub: '圧縮の前に音を小さくする量', unit: 'dB',
    min: -60, max: 0, v: 0, ph: '例 -20', step: 3, big: 12, sign: 'any', notation: 'plain', inputmode: 'decimal',
    pre: [[-48, '−48'], [-24, '−24'], [-12, '−12'], [0, '0']],
  }),
  k: 'gain',
};
export const VOL = volParam(-12);
