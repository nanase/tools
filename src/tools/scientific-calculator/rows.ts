/**
 * 組み立て中の式。横に並ぶ部品の列（Row）を木にしたもので、値の計算は parse.ts で構文木に直してから行う。
 * 式は書き換えず、変えるたびに新しい列を作る。id は同じ部品なら編集しても変わらない
 */
import type { Val } from './calc';

/** 中に列を持つ部品 */
export const SLOTS = {
  frac: 2,
  sup: 1,
  sqrt: 1,
  root: 2,
  par: 1,
  abs: 1,
  logb: 2,
  npr: 2,
  ncr: 2,
  mod: 2,
  gcd: 2,
  lcm: 2,
  sin: 1,
  cos: 1,
  tan: 1,
  asin: 1,
  acos: 1,
  atan: 1,
  sinh: 1,
  cosh: 1,
  tanh: 1,
  asinh: 1,
  acosh: 1,
  atanh: 1,
  ln: 1,
  log: 1,
} as const;
export type Fn = keyof typeof SLOTS;
type Op = '+' | '-' | '*';

export type Item =
  /** 数字か小数点の 1 文字 */
  | { id: number; t: 'd'; c: string }
  | { id: number; t: 'op'; c: Op }
  | { id: number; t: 'fact' }
  /** 定数・文字。k は consts.ts のキーか、文字の名前 */
  | { id: number; t: 'k'; k: string }
  /** 前の答え */
  | { id: number; t: 'v'; v: Val; s: string }
  | { id: number; t: 'fn'; f: Fn; a: readonly Row[] };
export interface Row {
  id: number;
  i: readonly Item[];
}

let seq = 1;
const nid = (): number => seq++;
export const row = (i: readonly Item[] = []): Row => ({ id: nid(), i });
export const dig = (c: string): Item => ({ id: nid(), t: 'd', c });
export const num = (s: string): Item[] => [...s].map(dig);
export const op = (c: Op): Item => ({ id: nid(), t: 'op', c });
export const fact = (): Item => ({ id: nid(), t: 'fact' });
export const cst = (k: string): Item => ({ id: nid(), t: 'k', k });
export const ref = (v: Val, s: string): Item => ({ id: nid(), t: 'v', v, s });
export const fn = (f: Fn, ...a: Row[]): Item => ({
  id: nid(),
  t: 'fn',
  f,
  a: Array.from({ length: SLOTS[f] }, (_, i) => a[i] ?? row()),
});

export const mapRows = (r: Row, f: (r: Row) => Row): Row => ({
  ...r,
  i: r.i.map((x) => (x.t === 'fn' ? { ...x, a: x.a.map(f) } : x)),
});
/** 番号を振り直したコピー */
export const copy = (i: readonly Item[]): Item[] =>
  i.map((x) => (x.t === 'fn' ? { ...x, id: nid(), a: x.a.map((r) => row(copy(r.i))) } : { ...x, id: nid() }));

export function findRow(r: Row, id: number): Row | null {
  if (r.id === id) return r;
  for (const x of r.i)
    if (x.t === 'fn')
      for (const c of x.a) {
        const q = findRow(c, id);
        if (q) return q;
      }
  return null;
}
/** 部品の入っている列と、その中の番号 */
export function findItem(r: Row, id: number): { row: Row; at: number } | null {
  const at = r.i.findIndex((x) => x.id === id);
  if (at >= 0) return { row: r, at };
  for (const x of r.i)
    if (x.t === 'fn')
      for (const c of x.a) {
        const q = findItem(c, id);
        if (q) return q;
      }
  return null;
}
/** 列 id を持つ部品。いちばん外の列なら null */
export function ownerOf(r: Row, id: number): { row: Row; at: number; k: number } | null {
  for (const [at, x] of r.i.entries())
    if (x.t === 'fn')
      for (const [k, c] of x.a.entries()) {
        if (c.id === id) return { row: r, at, k };
        const q = ownerOf(c, id);
        if (q) return q;
      }
  return null;
}
export const setRow = (r: Row, id: number, i: readonly Item[]): Row =>
  r.id === id ? { ...r, i } : mapRows(r, (c) => setRow(c, id, i));
export const isSup = (x: Item | undefined): x is Item & { t: 'fn' } => x?.t === 'fn' && x.f === 'sup';
/** 後ろに付く記号（累乗と階乗） */
export const isPost = (x: Item | undefined): boolean => isSup(x) || x?.t === 'fact';
export const isOp = (x: Item | undefined): boolean => x?.t === 'op';

/** 番号 at の部品と一緒に扱う範囲 [始まり, 終わり)。続く数字は 1 つの数とみなす */
export function unit(i: readonly Item[], at: number): [number, number] {
  let a = at,
    b = at + 1;
  if (i[at]?.t === 'd') {
    while (i[a - 1]?.t === 'd') a--;
    while (i[b]?.t === 'd') b++;
  }
  return [a, b];
}
/** 番号 at の手前で終わる項（数・関数などと、その後ろに付く累乗・階乗）の始まり。なければ at */
export function termStart(i: readonly Item[], at: number): number {
  let a = at;
  while (isPost(i[a - 1])) a--;
  if (a > 0 && !isOp(i[a - 1])) return unit(i, a - 1)[0];
  return a;
}
/** 番号 at の手前で終わる、掛け算の記号を省いて続く項の始まり */
export function chainStart(i: readonly Item[], at: number): number {
  let a = at;
  for (;;) {
    const b = termStart(i, a);
    if (b === a) return a;
    a = b;
  }
}
/** 番号 at を含む項の範囲。後ろに付く累乗・階乗まで入れる */
export function termAt(i: readonly Item[], at: number): [number, number] {
  let [a, b] = unit(i, at);
  if (isOp(i[at])) return [a, b];
  if (isPost(i[at])) a = termStart(i, at + 1);
  while (isPost(i[b])) b++;
  return [a, b];
}
