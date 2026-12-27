/** ソートのアルゴリズムの一覧と、その名前・計算量。手順は系統ごとのファイル（exchange・selection など）にあり、Rec を通して記録する */

import { bubble, comb, gnome, oddeven, shaker } from './exchange';
import { binsert, insertion, shell } from './insertion';
import { bmerge, inplaceMerge, merge, power, tim } from './merge';
import { batcher, bitonic, pairwise } from './network';
import { americanFlag, bead, bucket, counting, flash, radixLsd, radixMsd } from './noncomparison';
import { dual, intro, pdq, quick3, quickLast, quickMed, quickMid } from './partition';
import type { Fn } from './recorder';
import { cycle, dselection, heap, pancake, selection, smooth } from './selection';
import { bogo, bozo, slow, stooge } from './slow';

export interface Alg {
  id: string;
  /** 選択肢の名前 */
  s: string;
  /** 見出しの名前 */
  f: string;
  /** 分類 */
  g: string;
  fn: Fn;
  /** 計算量（HTML） */
  b: string;
  a: string;
  w: string;
  /** 補助メモリ（HTML） */
  m: string;
  /** 安定か */
  st: boolean;
  /** ピボットのマークの名前 */
  pv?: string;
  /** 範囲のマークの名前 */
  rg?: string;
  /** ギャップなどのマークの名前 */
  inf?: string;
  /** 操作の回数の上限 */
  lim?: number;
}

const NL = 'n log n',
  N2 = 'n²',
  NL2 = 'n log²n',
  UNK = '不明',
  BOGO_LIMIT = 200000;

const A = (
  id: string,
  s: string,
  f: string,
  g: string,
  fn: Fn,
  [b, a, w, m]: readonly [string, string, string, string],
  st: boolean,
  o: Pick<Alg, 'pv' | 'rg' | 'inf' | 'lim'> = {},
): Alg => ({ id, s, f, g, fn, b, a, w, m, st, ...o });

export const GROUPS = ['交換', '選択', '挿入', 'マージ', '分割', '非比較', 'ネットワーク', '遅い'] as const;

export const ALGS: readonly Alg[] = [
  A('bubble', 'バブル', 'バブルソート', '交換', bubble, ['n', N2, N2, '1'], true),
  A('shaker', 'シェーカー', 'シェーカーソート', '交換', shaker, ['n', N2, N2, '1'], true),
  A('comb', 'コム', 'コムソート', '交換', comb, [NL, UNK, N2, '1'], false, { inf: 'ギャップ' }),
  A('gnome', 'ノーム', 'ノームソート', '交換', gnome, ['n', N2, N2, '1'], true),
  A('oddeven', '奇偶転置', '奇偶転置ソート', '交換', oddeven, ['n', N2, N2, '1'], true),
  A('selection', '選択', '選択ソート', '選択', selection, [N2, N2, N2, '1'], false, { pv: '最小' }),
  A('dselection', '双方向選択', '双方向選択ソート', '選択', dselection, [N2, N2, N2, '1'], false, { pv: '最小・最大' }),
  A('heap', 'ヒープ', 'ヒープソート', '選択', heap, [NL, NL, NL, '1'], false, { rg: 'ヒープ' }),
  A('smooth', 'スムース', 'スムースソート', '選択', smooth, ['n', NL, NL, '1'], false),
  A('cycle', 'サイクル', 'サイクルソート', '選択', cycle, [N2, N2, N2, '1'], false, { pv: '運ぶ値' }),
  A('pancake', 'パンケーキ', 'パンケーキソート', '選択', pancake, [N2, N2, N2, '1'], false, { pv: '最大' }),
  A('insertion', '挿入', '挿入ソート', '挿入', insertion, ['n', N2, N2, '1'], true, { pv: 'キー' }),
  A('binsert', '二分挿入', '二分挿入ソート', '挿入', binsert, [NL, N2, N2, '1'], true, { pv: 'キー' }),
  A('shell', 'シェル', 'シェルソート', '挿入', shell, [NL, UNK, UNK, '1'], false, { inf: 'ギャップ' }),
  A('merge', 'マージ', 'マージソート', 'マージ', merge, [NL, NL, NL, 'n'], true),
  A('bmerge', 'ボトムアップ', 'ボトムアップマージソート', 'マージ', bmerge, [NL, NL, NL, 'n'], true),
  A('tim', 'ティム', 'ティムソート（簡略版）', 'マージ', tim, ['n', NL, NL, 'n'], true, { rg: 'ラン' }),
  A('power', 'パワー', 'パワーソート（簡略版）', 'マージ', power, ['n', NL, NL, 'n'], true, { rg: 'ラン' }),
  A(
    'inplace',
    'インプレース',
    'インプレースマージソート（SymMerge）',
    'マージ',
    inplaceMerge,
    [NL, NL2, NL2, 'log n'],
    true,
  ),
  A(
    'quick-last',
    'クイック（末尾）',
    'クイックソート（末尾をピボット）',
    '分割',
    quickLast,
    [NL, NL, N2, 'log n'],
    false,
    {
      pv: 'ピボット',
    },
  ),
  A(
    'quick-mid',
    'クイック（中央）',
    'クイックソート（中央をピボット）',
    '分割',
    quickMid,
    [NL, NL, N2, 'log n'],
    false,
    {
      pv: 'ピボット',
    },
  ),
  A(
    'quick-med',
    'クイック（中央値）',
    'クイックソート（3 値の中央値をピボット）',
    '分割',
    quickMed,
    [NL, NL, N2, 'log n'],
    false,
    { pv: 'ピボット' },
  ),
  A('quick3', '3 分割クイック', '3 分割クイックソート', '分割', quick3, ['n', NL, N2, 'log n'], false, {
    pv: 'ピボット',
  }),
  A('dual', 'デュアルピボット', 'デュアルピボットクイックソート', '分割', dual, [NL, NL, N2, 'log n'], false, {
    pv: 'ピボット',
  }),
  A('intro', 'イントロ', 'イントロソート', '分割', intro, [NL, NL, NL, 'log n'], false, { pv: 'ピボット' }),
  A('pdq', 'pdq', 'pdqsort（簡略版）', '分割', pdq, ['n', NL, NL, 'log n'], false, { pv: 'ピボット' }),
  A('counting', '計数', '計数ソート', '非比較', counting, ['n + k', 'n + k', 'n + k', 'n + k'], true),
  A('radix-lsd', '基数（LSD）', '基数ソート（LSD・基数 4）', '非比較', radixLsd, ['dn', 'dn', 'dn', 'n'], true, {
    inf: '桁',
  }),
  A('radix-msd', '基数（MSD）', '基数ソート（MSD・基数 4）', '非比較', radixMsd, ['dn', 'dn', 'dn', 'n'], true, {
    inf: '桁',
  }),
  A(
    'flag',
    'アメリカンフラッグ',
    'アメリカンフラッグソート（基数 4）',
    '非比較',
    americanFlag,
    ['dn', 'dn', 'dn', 'log n'],
    false,
    { inf: '桁' },
  ),
  A('bucket', 'バケット', 'バケットソート（√n 個）', '非比較', bucket, ['n', 'n√n', N2, 'n'], true, { rg: 'バケット' }),
  A('flash', 'フラッシュ', 'フラッシュソート', '非比較', flash, ['n', 'n', N2, 'n'], false, { pv: '運ぶ値' }),
  A('bead', 'ビーズ', 'ビーズソート', '非比較', bead, ['nk', 'nk', 'nk', 'n'], false, { inf: '段' }),
  A('bitonic', 'バイトニック', 'バイトニックソート', 'ネットワーク', bitonic, [NL2, NL2, NL2, 'log n'], false),
  A('batcher', '奇偶マージ', 'バッチャーの奇偶マージソート', 'ネットワーク', batcher, [NL2, NL2, NL2, '1'], false, {
    inf: '段',
  }),
  A('pairwise', 'ペアワイズ', 'ペアワイズソート', 'ネットワーク', pairwise, [NL2, NL2, NL2, '1'], false, { inf: '段' }),
  A(
    'stooge',
    'ストゥージ',
    'ストゥージソート',
    '遅い',
    stooge,
    ['n<sup>2.71</sup>', 'n<sup>2.71</sup>', 'n<sup>2.71</sup>', 'log n'],
    false,
  ),
  A(
    'slow',
    'スロー',
    'スローソート',
    '遅い',
    slow,
    ['n<sup>log n</sup>', 'n<sup>log n</sup>', 'n<sup>log n</sup>', 'n'],
    false,
  ),
  A('bogo', 'ボゴ', 'ボゴソート', '遅い', bogo, ['n', 'n·n!', '∞', '1'], false, { lim: BOGO_LIMIT }),
  A('bozo', 'ボゾ', 'ボゾソート', '遅い', bozo, ['n', 'n!〜n·n!', '∞', '1'], false, { lim: BOGO_LIMIT }),
];

const byId = new Map(ALGS.map((a) => [a.id, a]));
/** id のアルゴリズム（保存した値などで、ないときは undefined） */
export const findAlg = (id: string): Alg | undefined => byId.get(id);
export const algOf = (id: string): Alg => {
  const a = byId.get(id);
  if (!a) throw new Error(`unknown algorithm: ${id}`);
  return a;
};
