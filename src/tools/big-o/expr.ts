/**
 * 計算量の式の木。組み立て・編集・比較だけを扱う。値は value.ts、オーダーへの整理は order.ts、表示は render.ts にある。
 * 式は書き換えず、変えるたびに新しい木を作る。id は同じ部品なら編集しても変わらない
 */

export type E =
  | { id: number; t: 'hole' }
  | { id: number; t: 'n' }
  | { id: number; t: 'num'; v: number }
  | { id: number; t: 'add' | 'mul'; a: E[] }
  | { id: number; t: 'pow'; b: E; e: E }
  | { id: number; t: 'div'; p: E; q: E }
  /** 底が b の対数。底を書かない log は 2 */
  | { id: number; t: 'logb'; b: E; x: E }
  | { id: number; t: 'log' | 'sqrt' | 'fact' | 'lstar' | 'alpha'; x: E };

let seq = 1;
export const hole = (): E => ({ id: seq++, t: 'hole' });
export const N = (): E => ({ id: seq++, t: 'n' });
export const num = (v: number): E => ({ id: seq++, t: 'num', v });
export const add = (...a: E[]): E => ({ id: seq++, t: 'add', a });
export const mul = (...a: E[]): E => ({ id: seq++, t: 'mul', a });
export const pow = (b: E, e: E): E => ({ id: seq++, t: 'pow', b, e });
export const log = (x: E): E => ({ id: seq++, t: 'log', x });
export const sqrt = (x: E): E => ({ id: seq++, t: 'sqrt', x });
export const fact = (x: E): E => ({ id: seq++, t: 'fact', x });
export const div = (p: E, q: E): E => ({ id: seq++, t: 'div', p, q });
export const logb = (b: E, x: E): E => ({ id: seq++, t: 'logb', b, x });
export const lstar = (x: E): E => ({ id: seq++, t: 'lstar', x });
export const alpha = (x: E): E => ({ id: seq++, t: 'alpha', x });

export const kids = (e: E): E[] =>
  e.t === 'add' || e.t === 'mul'
    ? e.a
    : e.t === 'pow'
      ? [e.b, e.e]
      : e.t === 'div'
        ? [e.p, e.q]
        : e.t === 'logb'
          ? [e.b, e.x]
          : 'x' in e
            ? [e.x]
            : [];
/** 子を順に f で置き換えた新しい式（id は保つ） */
export function mapKids(e: E, f: (c: E) => E): E {
  if (e.t === 'add' || e.t === 'mul') return { ...e, a: e.a.map(f) };
  if (e.t === 'pow') return { ...e, b: f(e.b), e: f(e.e) };
  if (e.t === 'div') return { ...e, p: f(e.p), q: f(e.q) };
  if (e.t === 'logb') return { ...e, b: f(e.b), x: f(e.x) };
  if ('x' in e) return { ...e, x: f(e.x) };
  return e;
}
export const clone = (e: E): E => ({ ...mapKids(e, clone), id: seq++ });
export const hasHole = (e: E): boolean => e.t === 'hole' || kids(e).some(hasHole);
export const find = (e: E, id: number): E | null => {
  if (e.id === id) return e;
  for (const c of kids(e)) {
    const r = find(c, id);
    if (r) return r;
  }
  return null;
};
export const parentOf = (e: E, id: number): E | null => {
  for (const c of kids(e)) {
    if (c.id === id) return e;
    const r = parentOf(c, id);
    if (r) return r;
  }
  return null;
};
/** id の部分を y に替える */
export const swap = (e: E, id: number, y: E): E => (e.id === id ? y : mapKids(e, (c) => swap(c, id, y)));

/** 積の中の積・和の中の和を平らにし、1 つだけの積・和を外す */
export function tidy(e: E): E {
  const x = mapKids(e, tidy);
  if (x.t !== 'add' && x.t !== 'mul') return x;
  const a = x.a.flatMap((c) => (c.t === x.t ? (c as { a: E[] }).a : [c]));
  return a.length === 1 ? a[0] : { ...x, a };
}

/** id の部分を外す。累乗の指数は指数ごと無くし、積・和からは項を抜き、ほかは空きに戻す */
export function remove(root: E, id: number): E {
  if (root.id === id) return hole();
  const p = parentOf(root, id);
  if (!p) return root;
  if (p.t === 'add' || p.t === 'mul') return tidy(swap(root, p.id, { ...p, a: p.a.filter((c) => c.id !== id) }));
  if (p.t === 'pow' && p.e.id === id) return tidy(swap(root, p.id, p.b));
  if (p.t === 'div' && p.q.id === id) return tidy(swap(root, p.id, p.p));
  return swap(root, id, hole());
}

/** 数の部品か */
export const isC = (e: E): e is E & { t: 'num' } => e.t === 'num';
/** n を含むか */
export const hasN = (e: E): boolean => e.t === 'n' || kids(e).some(hasN);
/** 形だけで決まる文字列。id は含まない */
export const str = (e: E): string => (e.t === 'num' ? String(e.v) : `${e.t}(${kids(e).map(str).join(',')})`);
export const same = (a: E, b: E): boolean => str(a) === str(b);
