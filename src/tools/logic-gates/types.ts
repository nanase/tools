/** 論理ゲートのページの型: ノード・配線・回路のサンプル */

import type { GateType } from '@lib/logic/gate-shape';

export type Bit = 0 | 1;
export type NodeType = GateType | 'in' | 'out' | 'j';

/** 入力のつなぎ方。x: 縦に折れる位置、p: 通る点（帰還の線）、dot: 分かれ目の点を描く */
export interface Wire {
  s: string;
  x?: number;
  p?: readonly (readonly [number, number])[];
  dot?: boolean;
}
/** 回路の部品。x・y はゲートなら左端と中央、入力・出力は箱と丸の左端と中央 */
export interface Node {
  id: string;
  t: NodeType;
  x: number;
  y: number;
  ins: Wire[];
  /** 画面の名前（入力・出力） */
  lb: string;
  /** 分かれる縦の線の x（入力・ゲート） */
  bus?: number;
  /** タイミングチャートの「途中の信号」に出す名前 */
  nm?: string;
}
/** 前の状態も使う回路の動作の表の 1 行 */
export interface SeqRow {
  c: readonly (number | string)[];
  m: (v: Record<string, Bit>, edge: boolean) => boolean;
  nt: string;
  warn?: boolean;
}
export interface Sample {
  id: string;
  g: 'basic' | 'comb' | 'seq';
  name: string;
  sub: string;
  /** 論理式（HTML。上線は <span class="ov">） */
  expr: readonly string[];
  nodes: Node[];
  uses: readonly string[];
  /** 真理値表の右の補足（加算の式など） */
  extra?: (v: Record<string, Bit>) => string;
  /** 回路の下の補足 */
  hint?: string;
  /** ゲートの初めの値（ラッチなど輪になった回路） */
  init?: Record<string, Bit>;
  /** 入力の初めの値（0 で働く入力は 1 から） */
  defIn?: Record<string, Bit>;
  /** 発振を見せる回路 */
  osc?: boolean;
  /** 立ち上がりで動く入力 */
  edge?: string;
  seq?: { cols: readonly string[]; rows: readonly SeqRow[] };
}
