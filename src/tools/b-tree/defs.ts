/** B木のページの方式（B木・B+木など）の定義と、工程ごとの計算量・手順の説明 */

export type Kind = 'b' | 'bp' | 'bs' | 'td' | 'cow' | 'be' | 'bst';
export type Method = 'add' | 'bulk';
export type DelMode = 'half' | 'empty';
/** 工程の番号: 追加・検索・範囲・削除 */
export type Stage = 0 | 1 | 2 | 3;
export type OpKey = 'add' | 'find' | 'range' | 'del';

export interface Def {
  id: string;
  name: string;
  kind: Kind;
  ex: string;
}
export const DEFS: readonly Def[] = [
  { id: 'b', name: 'B木', kind: 'b', ex: 'SQLite の索引' },
  { id: 'bp', name: 'B+木', kind: 'bp', ex: 'SQLite の表・MySQL の InnoDB・PostgreSQL の索引' },
  { id: 'bs', name: 'B*木', kind: 'bs', ex: 'ページの空きを減らしたいとき' },
  { id: 'td', name: 'トップダウン分割', kind: 'td', ex: '親へ戻らずに追加したいとき' },
  { id: 'cow', name: 'コピーオンライト', kind: 'cow', ex: 'LMDB・Btrfs' },
  { id: 'be', name: 'Bε木', kind: 'be', ex: 'TokuDB・BetrFS' },
  { id: 'bst', name: '二分探索木（参考）', kind: 'bst', ex: '要素が少なくメモリ上だけで使うとき' },
];
export const defOf = (id: string): Def | undefined => DEFS.find((d) => d.id === id);

export const STAGES: readonly (readonly [OpKey, string, string])[] = [
  ['add', '追加', '全部を木に入れる'],
  ['find', '検索', '選んだキーを探す'],
  ['range', '範囲検索', '続いたキーを読む'],
  ['del', '削除', '半分を消す'],
];
const LOG = 'O(log<sub>m</sub> n)';
const RANGE = 'O(log<sub>m</sub> n + k/m)';
const SAME: Record<OpKey, string> = { find: LOG, add: LOG, range: RANGE, del: LOG };
/** 計算量はノードを読み書きする回数。* は償却。m は次数、k は読むキーの数である */
export const BIG_O: Record<string, Record<OpKey, string>> = {
  b: SAME,
  bp: SAME,
  bs: SAME,
  td: SAME,
  cow: SAME,
  be: { find: LOG, add: 'O(log<sub>m</sub> n / m)*', range: RANGE, del: 'O(log<sub>m</sub> n / m)*' },
  bst: { find: 'O(n)', add: 'O(n)', range: 'O(n)', del: 'O(n)' },
};
const HOW: Record<OpKey, string> = {
  add: '根から葉へ下り、あふれたら分割',
  find: '根から葉へ下る',
  range: '始まりのキーを探し、順に読む',
  del: '消して、足りなければ併合',
};
const HOW_BY: Partial<Record<Kind, Partial<Record<OpKey, string>>>> = {
  bp: { range: '始まりの葉を探し、葉を横へ読む' },
  bs: {
    add: 'あふれたら隣へ移し、隣も満杯なら 2 つを 3 つへ',
    del: '足りなければ借り、借りられなければ 3 つを 2 つへ',
  },
  td: { add: '下りながら満杯のノードを分割' },
  cow: { add: '葉から根までを別のページへコピー', del: '葉から根までを別のページへコピー' },
  be: {
    add: '根のバッファへ入れ、満杯ならまとめて下へ',
    del: '削除マークを根のバッファへ',
    find: 'バッファも見ながら下る',
  },
  bst: { add: '根から下り、空いた枝につなぐ', del: '消して、右の最小を上げる', find: '根から下る' },
};
export const howOf = (d: Def, k: OpKey): string => HOW_BY[d.kind]?.[k] ?? HOW[k];
