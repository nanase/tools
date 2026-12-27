/** B木のページの記録の型。ノード・回数・1 手ごとのコマ・全体の記録 */

import type { Def, Stage } from './defs';

export interface Msg {
  k: number;
  del?: boolean;
}
export interface Node {
  id: number;
  k: number[];
  c: number[];
  leaf: boolean;
  /** B+木の右隣の葉 */
  next: number;
  /** Bε木のバッファ */
  buf: Msg[];
  /** ディスクのページの番号 */
  pg: number;
  /** 最後に書き換えたコマ（コマどうしで変更しない部品を共有する） */
  f: number;
}
export interface Counts {
  r: number;
  w: number;
  c: number;
  s: number;
  m: number;
}
export interface Frame {
  N: readonly (Node | null)[];
  root: number;
  say: string;
  /** 読んでいる・書いているノード */
  r: readonly number[];
  w: readonly number[];
  /** あふれ・不足のノード */
  bad: number;
  /** 比べているキーの場所 [ノード, 添字] */
  cell: readonly [number, number] | null;
  /** 動かしたキー */
  hot: readonly number[];
  /** 読み出したキー */
  got: readonly number[];
  /** 下る枝 [ノード, 枝の添字] */
  edge: readonly [number, number] | null;
  /** 今のノードの上に出すラベル。q は探しているラベル（検索・削除・範囲）、hi は範囲の終わり */
  cur: { k: number; at: number; q: boolean; hi?: number } | null;
  cnt: Counts;
  /** 追加した個数 */
  next: number;
  /** 工程 */
  s: Stage;
  /** 工程の中の操作の番号 */
  tok: number;
  /** 範囲で読んだキー */
  out: readonly number[];
  /** コピーオンライトの古いページ */
  stale: readonly number[];
}
export interface Trace {
  def: Def;
  m: number;
  maxK: number;
  minK: number;
  /** 根のキーの上限。B*木だけ他のノードより多い */
  rootK: number;
  frames: Frame[];
  starts: [number, number, number, number];
  totals: [Counts, Counts, Counts, Counts];
  /** 待機中のキーの順 */
  keys: readonly number[];
  vm: number;
  bufCap: number;
  leafCopy: boolean;
  /** 記録の中で最も深い段数 */
  maxDepth: number;
}
export interface RunOpt {
  /** 空で解放（B+木だけ） */
  free?: boolean;
  /** キーの最大値。省くとキーの数で決める */
  vm?: number;
}
