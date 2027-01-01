/** 選択肢と数値の行 */
import { outVol } from '@lib/music/play-params';
import { minus } from '@lib/num/format';
import { linDef, type ParamDef, unitFormat } from '@lib/ui/param-def';
import { isPlate, PIECES, type PieceId } from './pieces';

/** 叩く強さ（0〜1）。初めは普通 */
export const FORCES = [
  [0.2, '弱い'],
  [0.6, '普通'],
  [0.95, '強い'],
] as const;
export const FORCE0 = 0.6;

const semis = (v: number): string => (v > 0 ? `+${v}` : minus(String(v)));
const pitch = (id: PieceId, name: string): ParamDef => ({
  ...linDef({
    k: `ten-${id}`,
    nm: `${name}の音の高さ`,
    sym: '',
    name: '音の高さ',
    sub: '太鼓の皮を強く張るほど高くなります',
    unit: '半音',
    /* バスドラムは、低くしすぎると基本の高さより上の響きの方が強くなる */
    min: id === 'kick' ? -3 : -4,
    max: 4,
    v: 0,
    step: 0.5,
    big: 1,
    ph: '例 +2',
    sign: 'any',
    notation: 'plain',
  }),
  format: unitFormat(semis, '半音'),
});
const times = (k: string, nm: string, name: string, sub: string, min: number, max: number): ParamDef =>
  linDef({
    k,
    nm,
    sym: '',
    name,
    sub,
    unit: '倍',
    min,
    max,
    v: 1,
    step: 0.1,
    big: 0.5,
    ph: '例 0.5',
    notation: 'plain',
  });

/** 楽器ごとの設定の行 */
export const ROWS: readonly { id: PieceId; defs: readonly ParamDef[] }[] = PIECES.map((p) => {
  const { id, name } = p,
    plate = isPlate(p),
    decay = times(
      `dur-${id}`,
      `${name}の余韻の長さ`,
      '余韻の長さ',
      plate ? 'シンバルにテープを貼ると短くなります' : '皮にテープなどを貼ると短くなります',
      plate ? 0.5 : 0.3,
      1.5,
    ),
    wire = times(
      'wire-snare',
      'スネアドラムの響き線の音量',
      '響き線の音量',
      '裏側の皮に当たる金属線の音量です',
      0.3,
      2,
    );
  return { id, defs: [...(plate ? [] : [pitch(id, name)]), decay, ...(id === 'snare' ? [wire] : [])] };
});

export const VOL0 = -7;
export const VOL = { ...outVol(VOL0), sub: 'スピーカの出力レベルです' };
