/** 操作の見せ方（回数・計算量の表記・ボタンの分け方）。単独のボタン（client.ts）と一覧の表（Matrix.astro）で使う */
import { bigO } from '@lib/ui/big-o';
import { type Def, type Op, opCurve } from './model';

/** 回数を見せるバーの数 */
export const N_SHOW = 32;

const counts = new Map<string, number>();
/** 要素数が N_SHOW のときの読み書きの回数 */
export function countOf(d: Def, op: Op): number {
  const k = `${d.id}:${op.key}`;
  let c = counts.get(k);
  if (c === undefined) {
    [c] = opCurve(d, op, [N_SHOW]);
    counts.set(k, c);
  }
  return c;
}
export const countText = (d: Def, op: Op): string => {
  const v = countOf(d, op);
  return `${Number.isInteger(v) ? v : v.toFixed(1)} 回`;
};
/** 計算量の HTML。償却の計算量には * を付ける */
export const orderHtml = (op: Op): string => bigO(op.o.replace('償却 ', '') + (op.amort ? '*' : ''));

/** 単独の操作のボタンの 3 つの列。操作の無い列は空にする */
export function opColumns(d: Def): readonly (readonly [string, readonly Op[]])[] {
  const isRead = (o: Op): boolean => o.key === 'get' || o.key === 'find';
  return [
    ['追加', d.ops.filter((o) => o.add)],
    ['読み取り', d.ops.filter(isRead)],
    ['取り出し', d.ops.filter((o) => !o.add && !isRead(o))],
  ];
}
