/** 聴き比べのページの数値の表記 */
import { minus } from '@lib/num/format';

/** SN 比 [dB]（誤差がなければ ∞） */
export const snrLabel = (v: number): string => (Number.isFinite(v) ? minus(v.toFixed(1)) : '∞');
/** 入力レベル [dB]（正の値には + を付ける） */
export const levelLabel = (v: number): string => (v > 0 ? `+${v}` : `${v}`.replace('-', '−'));
