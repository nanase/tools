/** 部品の列を構文木に直す。優先順位は 後ろに付く記号・負号・掛け算・足し算と引き算 の順 */

import type { Val } from './calc';
import type { Fn, Item, Row } from './rows';

/** 構文木の元になった範囲。列の id と、その中の [始まり, 終わり) */
export type Span = readonly [number, number, number];
/** at は、間違いを示すときに指す部品の id */
export type Ast = { sp?: Span } & Node;
type Node =
  | { t: 'hole'; at: number }
  | { t: 'num'; s: string; at: number }
  | { t: 'k'; k: string; at: number }
  | { t: 'v'; v: Val; at: number }
  | { t: 'neg'; x: Ast; at: number }
  | { t: 'fact'; x: Ast; at: number }
  | { t: 'add' | 'sub' | 'mul' | 'pow'; x: Ast; y: Ast; at: number }
  | { t: 'fn'; f: Fn; a: readonly Ast[]; at: number };

export function parse(r: Row): Ast {
  const q = r.i;
  let p = 0;
  /** a の範囲を、番号 from から今の位置までとする */
  const to = (a: Node, from: number): Ast => ({ ...a, sp: [r.id, from, p] });
  const hole = (): Ast => ({ t: 'hole', at: r.id });
  const isOp = (c: string): boolean => {
    const x = q[p];
    return x?.t === 'op' && c.includes(x.c);
  };
  function sum(): Ast {
    const a = p;
    let x = prod();
    while (isOp('+-')) {
      const o = q[p++] as Item & { t: 'op' };
      x = to({ t: o.c === '+' ? 'add' : 'sub', x, y: prod(), at: o.id }, a);
    }
    return x;
  }
  function prod(): Ast {
    const a = p;
    let x = signed();
    while (p < q.length && !isOp('+-')) {
      const o = q[p];
      if (isOp('*')) {
        p++;
        x = to({ t: 'mul', x, y: signed(), at: o.id }, a);
      } else x = to({ t: 'mul', x, y: post(), at: o.id }, a);
    }
    return x;
  }
  /** −2² は −(2²) と読む */
  function signed(): Ast {
    const o = q[p];
    if (isOp('-')) {
      const a = p++;
      return to({ t: 'neg', x: signed(), at: o.id }, a);
    }
    if (isOp('+')) {
      p++;
      return signed();
    }
    return post();
  }
  function post(): Ast {
    const a = p;
    let x = atom();
    for (;;) {
      const o = q[p++];
      if (o?.t === 'fact') x = to({ t: 'fact', x, at: o.id }, a);
      else if (o?.t === 'fn' && o.f === 'sup') x = to({ t: 'pow', x, y: parse(o.a[0]), at: o.id }, a);
      else {
        p--;
        return x;
      }
    }
  }
  function atom(): Ast {
    const o = q[p];
    if (!o || o.t === 'op' || o.t === 'fact' || (o.t === 'fn' && o.f === 'sup')) return hole();
    if (o.t === 'd') {
      const a = p;
      let s = '';
      for (let x: Item = o; x?.t === 'd'; x = q[p]) {
        s += x.c;
        p++;
      }
      return to({ t: 'num', s, at: o.id }, a);
    }
    p++;
    if (o.t === 'k') return to({ t: 'k', k: o.k, at: o.id }, p - 1);
    if (o.t === 'v') return to({ t: 'v', v: o.v, at: o.id }, p - 1);
    return to({ t: 'fn', f: o.f, a: o.a.map(parse), at: o.id }, p - 1);
  }
  return q.length ? sum() : hole();
}

export const kids = (a: Ast): readonly Ast[] => (a.t === 'fn' ? a.a : 'y' in a ? [a.x, a.y] : 'x' in a ? [a.x] : []);
export const hasHole = (a: Ast): boolean => a.t === 'hole' || kids(a).some(hasHole);
export const hasTrig = (a: Ast): boolean => (a.t === 'fn' && /^a?(sin|cos|tan)$/.test(a.f)) || kids(a).some(hasTrig);
export const names = (a: Ast, out = new Set<string>()): Set<string> => {
  if (a.t === 'k') out.add(a.k);
  for (const c of kids(a)) names(c, out);
  return out;
};
/** 空きを除いた、途中までの式。何も残らなければ null */
export function prune(a: Ast): Ast | null {
  if (a.t === 'hole') return null;
  if (a.t === 'fn') {
    const q = a.a.map(prune);
    if (a.f === 'par' || !q.includes(null)) return q.includes(null) ? null : { ...a, a: q as Ast[] };
    /* 分母が空きなら分子だけを使う */
    return a.f === 'frac' ? q[0] : null;
  }
  if (a.t === 'neg' || a.t === 'fact') {
    const x = prune(a.x);
    return x && { ...a, x };
  }
  if ('y' in a) {
    const x = prune(a.x),
      y = prune(a.y);
    if (x && y) return { ...a, x, y };
    if (a.t === 'pow') return x;
    if (!x && y && a.t === 'sub') return { t: 'neg', x: y, at: a.at };
    return x ?? y;
  }
  return a;
}
