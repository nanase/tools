/** 「面の振動」で初めに比べる 2 つの叩き方 */
import { KEYS, type Key } from './keys';
import { type PieceId, pieceOf, placeName } from './pieces';

export interface Place {
  /** 中心からの割合と向き */
  r: number;
  th: number;
  /** 強さ。無ければ、選んでいる強さ */
  v?: number;
}
/** 奏者に近い側と、斜め横 */
const FRONT = Math.PI / 2,
  SIDE = 0.9;
const pair = (a: number, b: number): readonly [Place, Place] => [
  { r: a, th: FRONT },
  { r: b, th: SIDE },
];
export const PLACES: Record<PieceId, readonly [Place, Place]> = {
  /* バスドラムは同じ場所しか叩けないので、強さを比べる */
  kick: [
    { r: 0.06, th: 0, v: 0.2 },
    { r: 0.06, th: 0, v: 0.95 },
  ],
  snare: pair(0.06, 0.8),
  tom1: pair(0.06, 0.8),
  tom2: pair(0.06, 0.8),
  floor: pair(0.06, 0.8),
  hat: pair(0.55, 0.9),
  crash: pair(0.2, 0.92),
  ride: pair(0.2, 0.62),
};
export const nameAt = (id: PieceId, r: number): string => placeName(pieceOf(id), r);
/** PLACES の i 番と同じ呼び名の場所を叩くキー */
export const keyOf = (id: PieceId, i: number): Key | undefined =>
  KEYS.find((q) => q.id === id && nameAt(id, q.r) === nameAt(id, PLACES[id][i].r));
/** 強さの呼び名 */
export const forceName = (v: number): string => (v < 0.3 ? '弱い' : v < 0.75 ? '普通' : '強い');
