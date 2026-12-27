/** 入力のプリセット（DOM に依存しない）。長さ N の複素数列 [実部, 虚部] を返す */
import { mulberry32 } from '@lib/num/rng';

export type Sig = 'imp' | 'shift' | 'dc' | 'cos' | 'rot' | 'step' | 'mix' | 'rand';
/** [値, 表示] */
export const SIGS: readonly (readonly [Sig, string])[] = [
  ['imp', 'インパルス'],
  ['shift', 'ずれたインパルス'],
  ['dc', '一定'],
  ['cos', '余弦波 1 周期'],
  ['rot', '複素正弦波 2 周期'],
  ['step', 'ステップ'],
  ['mix', '余弦波 1 周期＋3 周期'],
  ['rand', '乱数'],
];

/** 再現できる乱数（mulberry32） */
export const rng = mulberry32;

/** 値は −1〜1 に収まる。'rot' だけ虚部がある（e^{i2π·2n/N}） */
export function signal(s: Sig, N: number, seed = 1): [Float64Array, Float64Array] {
  const re = new Float64Array(N),
    im = new Float64Array(N),
    w = (2 * Math.PI) / N,
    r = rng(seed);
  for (let n = 0; n < N; n++) {
    switch (s) {
      case 'imp':
        re[n] = n === 0 ? 1 : 0;
        break;
      case 'shift':
        re[n] = n === 1 ? 1 : 0;
        break;
      case 'dc':
        re[n] = 1;
        break;
      case 'cos':
        re[n] = Math.cos(w * n);
        break;
      case 'rot':
        re[n] = Math.cos(2 * w * n);
        im[n] = Math.sin(2 * w * n);
        break;
      case 'step':
        re[n] = n < N / 2 ? 1 : 0;
        break;
      case 'mix':
        re[n] = 0.5 * Math.cos(w * n) + 0.5 * Math.cos(3 * w * n);
        break;
      case 'rand':
        re[n] = Math.round((2 * r() - 1) * 100) / 100;
        break;
    }
  }
  return [re, im];
}
