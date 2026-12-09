/** 論理ゲートの働き（真理値）と名前 */

import type { GateType } from '@lib/logic/gate-shape';
import type { Bit, NodeType } from './types';

export const GF: Record<GateType, (a: Bit[]) => Bit> = {
  not: (a) => (a[0] ? 0 : 1),
  and: (a) => (a.every(Boolean) ? 1 : 0),
  or: (a) => (a.some(Boolean) ? 1 : 0),
  nand: (a) => (a.every(Boolean) ? 0 : 1),
  nor: (a) => (a.some(Boolean) ? 0 : 1),
  xor: (a) => (a.reduce<number>((p, q) => p ^ q, 0) ? 1 : 0),
  xnor: (a) => (a.reduce<number>((p, q) => p ^ q, 0) ? 0 : 1),
};
export const isGate = (t: NodeType): t is GateType => t in GF;
export const GNAME: Record<GateType, string> = {
  not: 'NOT',
  and: 'AND',
  or: 'OR',
  nand: 'NAND',
  nor: 'NOR',
  xor: 'XOR',
  xnor: 'XNOR',
};
