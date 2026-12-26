/** 式の編集。カーソルの位置と、部品を入れる・消す・はめる操作だけを決め、画面は扱わない */
import {
  chainStart,
  copy,
  type Fn,
  findItem,
  findRow,
  fn,
  type Item,
  isOp,
  isPost,
  isSup,
  op,
  ownerOf,
  type Row,
  row,
  setRow,
  termAt,
  termStart,
  unit,
} from './rows';

/** カーソル。列の、at 番目の部品の手前 */
interface Pos {
  row: number;
  at: number;
}
interface Sel {
  row: number;
  a: number;
  b: number;
}
export interface Doc {
  root: Row;
  pos: Pos;
  sel: Sel | null;
}
/** 入れる部品。wrap があれば、その番号の欄にほかの部品を包める */
export interface Piece {
  make: () => Item[];
  wrap?: number;
}
/** 包んだものを入れる欄 */
export const WRAP: Partial<Record<Fn, number>> = { root: 1, logb: 1 };

export const doc = (i: readonly Item[] = []): Doc => {
  const root = row(i);
  return { root, pos: { row: root.id, at: i.length }, sel: null };
};
const at = (d: Doc): Row => findRow(d.root, d.pos.row) ?? d.root;
const put = (root: Row, id: number, i: readonly Item[], n: number): Doc => ({
  root: setRow(root, id, i),
  pos: { row: id, at: n },
  sel: null,
});
export const splice = (i: readonly Item[], a: number, b: number, x: readonly Item[]): Item[] => [
  ...i.slice(0, a),
  ...x,
  ...i.slice(b),
];
/** 最初の空いた欄。なければ null */
function firstEmpty(i: readonly Item[]): Row | null {
  for (const x of i)
    if (x.t === 'fn')
      for (const r of x.a) {
        const q = r.i.length ? firstEmpty(r.i) : r;
        if (q) return q;
      }
  return null;
}
/** 入れた部品 x の空いた欄か、すぐ後ろにカーソルを置く */
function settle(root: Row, id: number, i: readonly Item[], x: readonly Item[], n: number): Doc {
  const e = firstEmpty(x),
    d = put(root, id, i, n);
  return e ? { ...d, pos: { row: e.id, at: 0 } } : d;
}
/** 包む部品 x の欄 k に i を入れる */
const fill = (x: Item, k: number, i: readonly Item[]): Item =>
  x.t === 'fn' ? { ...x, a: x.a.map((r, n) => (n === k ? { ...r, i } : r)) } : x;

const SIMPLE = new Set<Fn>(['par', 'abs', 'sqrt', 'root', 'mod']);
/** 累乗・階乗を付けても読み違えない部品か */
export const closed = (x: Item | undefined): boolean =>
  !!x && (x.t === 'd' || x.t === 'k' || x.t === 'v' || (x.t === 'fn' && SIMPLE.has(x.f)));

/** 小数点を入れられるか */
function dotOk(i: readonly Item[], n: number): boolean {
  let a = n,
    b = n;
  while (i[a - 1]?.t === 'd') a--;
  while (i[b]?.t === 'd') b++;
  return !i.slice(a, b).some((x) => x.t === 'd' && x.c === '.');
}

/** カーソルか選んだ範囲に部品を入れる */
export function insert(d: Doc, p: Piece): Doc {
  const x = p.make();
  if (d.sel) {
    const r = findRow(d.root, d.sel.row);
    if (r) {
      const { a, b } = d.sel,
        mid = r.i.slice(a, b);
      if (p.wrap !== undefined) {
        const w = x.map((q, n) => (n === x.length - 1 ? fill(q, p.wrap ?? 0, mid) : q));
        return settle(d.root, r.id, splice(r.i, a, b, w), w, a + w.length);
      }
      if (isPost(x[0])) {
        const one = b - a === 1 || unit(r.i, a)[1] === b,
          base = one ? mid : [fn('par', row(mid))];
        return settle(d.root, r.id, splice(r.i, a, b, [...base, ...x]), x, a + base.length + x.length);
      }
      return insert(put(d.root, r.id, splice(r.i, a, b, []), a), p);
    }
  }
  const r = at(d),
    n = d.pos.at,
    c = x[0];
  if (c?.t === 'd' && c.c === '.' && !dotOk(r.i, n)) return d;
  if (c?.t === 'op') {
    const q = r.i[n - 1];
    /* 続けて押した演算は置き換える。掛け算の後の − は負号として残す */
    if (q?.t === 'op' && !(c.c === '-' && q.c === '*')) {
      let a = n - 1;
      while (isOp(r.i[a - 1])) a--;
      if (a === 0 && c.c !== '-') return put(d.root, r.id, splice(r.i, 0, n, []), 0);
      return settle(d.root, r.id, splice(r.i, a, n, x), x, a + x.length);
    }
  }
  /* 累乗は、土台がなければ土台の空きにカーソルを置く */
  if (isPost(c) && (n === 0 || isOp(r.i[n - 1]))) return put(d.root, r.id, splice(r.i, n, n, x), n);
  return settle(d.root, r.id, splice(r.i, n, n, x), x, n + x.length);
}
/** 手前の項を分子にした分数。カーソルは分母に置く */
export function divide(d: Doc): Doc {
  if (d.sel) return insert(d, { make: () => [fn('frac')], wrap: 0 });
  const r = at(d),
    n = d.pos.at;
  let a = chainStart(r.i, n);
  /* 「6.02×10²³」は 1 つの数として、まとめて分子に入れる */
  if (
    n - a === 3 &&
    isSup(r.i[n - 1]) &&
    r.i[a].t === 'd' &&
    r.i[a + 1].t === 'd' &&
    isOp(r.i[a - 1]) &&
    r.i[a - 2]?.t === 'd'
  )
    a = unit(r.i, a - 2)[0];
  const top = r.i.slice(a, n),
    o = top[0],
    x = fn('frac', row(top.length === 1 && o?.t === 'fn' && o.f === 'par' ? o.a[0].i : top)) as Item & { t: 'fn' };
  return {
    root: setRow(d.root, r.id, splice(r.i, a, n, [x])),
    pos: { row: x.a[top.length ? 1 : 0].id, at: 0 },
    sel: null,
  };
}
/** 手前の項を部品の最初の欄に入れる。「5 nCr 2」のように、数を先に打つ順番のため */
export function around(d: Doc, p: Piece): Doc | null {
  const r = at(d),
    a = termStart(r.i, d.pos.at);
  return d.sel || a === d.pos.at ? null : insert({ ...d, sel: { row: r.id, a, b: d.pos.at } }, { ...p, wrap: 0 });
}
/** 演算の後ろに負号を入れる。「2−−3」など。もう負号が付いていれば null */
export function negate(d: Doc): Doc | null {
  const r = at(d),
    n = d.pos.at;
  if (d.sel || !isOp(r.i[n - 1]) || n < 2 || isOp(r.i[n - 2])) return null;
  return put(d.root, r.id, splice(r.i, n, n, [op('-')]), n + 1);
}
/**
 * カーソルを囲む、いちばん近い括弧か関数と、その欄の番号。なければ null。
 * 分数と累乗は括弧がないので飛ばす。ただし「exp(」のように括弧を打って開いた欄（held）は数える
 */
export function paren(
  root: Row,
  id: number,
  held: ReadonlySet<number>,
): { x: Item & { t: 'fn' }; row: Row; at: number; k: number } | null {
  for (let r = id; ; ) {
    const o = ownerOf(root, r);
    if (!o) return null;
    const x = o.row.i[o.at] as Item & { t: 'fn' };
    if ((x.f !== 'frac' && x.f !== 'sup') || held.has(r)) return { ...o, x };
    r = o.row.id;
  }
}
/**
 * 分母・指数・根号の中の全体を囲む括弧を外す。線や位置で範囲が分かるため。
 * 「1/(1+1)^2」のように続きがあると意味が変わるので、欄から出るときにだけ行う
 */
function peel(root: Row, id: number): Row {
  const o = ownerOf(root, id),
    x = o?.row.i[o.at],
    i = findRow(root, id)?.i ?? [],
    p = i[0];
  return x?.t === 'fn' &&
    (x.f === 'frac' || x.f === 'sup' || x.f === 'sqrt') &&
    i.length === 1 &&
    p.t === 'fn' &&
    p.f === 'par' &&
    p.a[0].i.length
    ? setRow(root, id, p.a[0].i)
    : root;
}
/** 閉じ括弧。いちばん近い括弧か関数の外に出る。なければ、列の始まりからを括弧で囲む */
export function close(d: Doc, held: ReadonlySet<number>): Doc {
  const o = paren(d.root, d.pos.row, held);
  if (o) {
    const { x } = o,
      /* 2 つの欄を持つ関数は、次の空いた欄へ進む */
      next = x.a[o.k + 1];
    if (next && !next.i.length) return { ...d, pos: { row: next.id, at: 0 }, sel: null };
    let { root } = d;
    for (let id = d.pos.row; id !== o.row.id; id = ownerOf(root, id)?.row.id ?? o.row.id) root = peel(root, id);
    return { root, pos: { row: o.row.id, at: o.at + 1 }, sel: null };
  }
  const r = d.root,
    n = r.id === d.pos.row ? d.pos.at : r.i.length;
  if (!n) return d;
  return put(r, r.id, splice(r.i, 0, n, [fn('par', row(r.i.slice(0, n)))]), 1);
}
/** 今の欄の外へ、右に出る */
export function leave(d: Doc): Doc {
  const o = ownerOf(d.root, d.pos.row);
  return o ? { root: peel(d.root, d.pos.row), pos: { row: o.row.id, at: o.at + 1 }, sel: null } : d;
}

export const removeRange = (d: Doc, s: Sel): Doc => {
  const r = findRow(d.root, s.row);
  return r ? put(d.root, r.id, splice(r.i, s.a, s.b, []), s.a) : d;
};
const blank = (x: Item): boolean => x.t !== 'fn' || x.a.every((r) => !r.i.length);
export function backspace(d: Doc): Doc {
  if (d.sel) return removeRange(d, d.sel);
  const r = at(d),
    n = d.pos.at,
    x = r.i[n - 1];
  if (x) {
    if (blank(x) || x.t !== 'fn') return put(d.root, r.id, splice(r.i, n - 1, n, []), n - 1);
    const last = x.a[x.a.length - 1];
    return { ...d, pos: { row: last.id, at: last.i.length } };
  }
  /* 欄の先頭では、その部品をほどいて中身を残す */
  const o = ownerOf(d.root, r.id);
  if (!o) return d;
  const f = o.row.i[o.at] as Item & { t: 'fn' },
    before = f.a.slice(0, o.k).flatMap((c) => c.i),
    all = f.a.flatMap((c) => c.i);
  return put(d.root, o.row.id, splice(o.row.i, o.at, o.at + 1, all), o.at + before.length);
}
export function del(d: Doc): Doc {
  if (d.sel) return removeRange(d, d.sel);
  const r = at(d),
    x = r.i[d.pos.at];
  if (!x) return d;
  if (blank(x)) return put(d.root, r.id, splice(r.i, d.pos.at, d.pos.at + 1, []), d.pos.at);
  return { ...d, pos: { row: (x as Item & { t: 'fn' }).a[0].id, at: 0 } };
}

/* ---------- カーソルを動かす ---------- */
export function move(d: Doc, dir: -1 | 1): Doc {
  if (d.sel) return { ...d, pos: { row: d.sel.row, at: dir < 0 ? d.sel.a : d.sel.b }, sel: null };
  const r = at(d),
    x = r.i[dir > 0 ? d.pos.at : d.pos.at - 1];
  if (x?.t === 'fn') {
    const c = x.a[dir > 0 ? 0 : x.a.length - 1];
    return { ...d, pos: { row: c.id, at: dir > 0 ? 0 : c.i.length } };
  }
  if (x) return { ...d, pos: { row: r.id, at: d.pos.at + dir } };
  const o = ownerOf(d.root, r.id);
  if (!o) return d;
  const next = (o.row.i[o.at] as Item & { t: 'fn' }).a[o.k + dir];
  if (next) return { ...d, pos: { row: next.id, at: dir > 0 ? 0 : next.i.length } };
  return { ...d, pos: { row: o.row.id, at: dir > 0 ? o.at + 1 : o.at } };
}
/** 上下の欄へ移る。分数の上と下、指数の中と外 */
export function vertical(d: Doc, dir: -1 | 1): Doc {
  let id = d.pos.row;
  const r = at(d),
    x = r.i[d.pos.at - 1];
  if (dir < 0 && x?.t === 'fn' && x.f === 'sup')
    return { ...d, pos: { row: x.a[0].id, at: x.a[0].i.length }, sel: null };
  for (;;) {
    const o = ownerOf(d.root, id);
    if (!o) return d;
    const f = o.row.i[o.at] as Item & { t: 'fn' };
    if (f.f === 'sup' && dir > 0) return { ...d, pos: { row: o.row.id, at: o.at + 1 }, sel: null };
    if ((f.f === 'frac' || f.f === 'root' || f.f === 'logb') && f.a[o.k + (f.f === 'logb' ? -dir : dir)]) {
      const c = f.a[o.k + (f.f === 'logb' ? -dir : dir)];
      return { ...d, pos: { row: c.id, at: Math.min(d.pos.at, c.i.length) }, sel: null };
    }
    id = o.row.id;
  }
}
/** 選んだ範囲の端を動かす。列の端まで来たら、その部品の全体へ広げる */
export function extend(d: Doc, dir: -1 | 1): Doc {
  const r = at(d),
    n = d.pos.at + dir,
    s = d.sel,
    anchor = s ? (s.a === d.pos.at ? s.b : s.a) : d.pos.at;
  if (n < 0 || n > r.i.length) {
    const o = ownerOf(d.root, r.id);
    if (!o) return d;
    return {
      ...d,
      pos: { row: o.row.id, at: dir > 0 ? o.at + 1 : o.at },
      sel: { row: o.row.id, a: o.at, b: o.at + 1 },
    };
  }
  return {
    ...d,
    pos: { row: r.id, at: n },
    sel: n === anchor ? null : { row: r.id, a: Math.min(n, anchor), b: Math.max(n, anchor) },
  };
}

/* ---------- ドラッグ ---------- */
/** 入れる・重ねて包むか置き換える・右上で累乗にする */
export type Kind = 'gap' | 'on' | 'sup';
export interface Site {
  k: Kind;
  row: number;
  a: number;
  b: number;
}
export interface Held {
  p: Piece;
  /** 演算の記号か、後ろに付く記号か、値か */
  c: 'op' | 'post' | 'val';
  /** 式の中の部品を動かしているときの、元の範囲 */
  from?: Sel;
  /** この行には入れない（行の答えを、その行の式に入れないため） */
  ban?: string;
}
/** 部品をはめられる場所をすべて並べる */
export function sites(root: Row, h: Held): Site[] {
  const out: Site[] = [];
  const walk = (r: Row): void => {
    const q = r.i,
      mine = h.from?.row === r.id ? h.from : null;
    for (let n = 0; n <= q.length; n++) {
      /* 数の途中と、累乗の手前には入れない */
      if (q[n]?.t === 'd' && q[n - 1]?.t === 'd') continue;
      if (isPost(q[n])) continue;
      if (mine && n >= mine.a && n <= mine.b) continue;
      const L = q[n - 1],
        R = q[n];
      if (h.c === 'op' && (isOp(L) || (isOp(R) && n > 0) || (R && !n))) continue;
      if (h.c === 'post' && (!L || isOp(L)) && !(isOp(R) || !R)) continue;
      if (h.c === 'post' && (!L || isOp(L)) && q.length) continue;
      out.push({ k: 'gap', row: r.id, a: n, b: n });
    }
    for (let n = 0; n < q.length; ) {
      const x = q[n],
        [a, b] = termAt(q, n),
        over = mine && a < mine.b && b > mine.a;
      if (!isOp(x) && !over) {
        if (h.p.wrap !== undefined) out.push({ k: 'on', row: r.id, a, b });
        else if (h.c === 'val' && x.t !== 'fn') out.push({ k: 'on', row: r.id, a: unit(q, n)[0], b: unit(q, n)[1] });
        if (h.c === 'val' && h.p.wrap === undefined && x.t !== 'fn' && !isPost(q[unit(q, n)[1]]))
          out.push({ k: 'sup', row: r.id, a: b, b });
      }
      if (isOp(x) && h.c === 'op' && !over) out.push({ k: 'on', row: r.id, a, b });
      if (!over)
        for (let m = a; m < b; m++) {
          const f = q[m];
          if (f.t === 'fn') f.a.forEach(walk);
        }
      n = Math.max(b, n + 1);
    }
  };
  walk(root);
  return out;
}
/** 場所 s にはめた式。カーソルは、はめた部品の空いた欄か、すぐ後ろに置く */
export function drop(d: Doc, h: Held, s: Site): Doc {
  const x = h.p.make();
  let { a, b } = s,
    root = d.root;
  if (h.from) {
    const f = h.from,
      r = findRow(root, f.row);
    if (r) {
      root = setRow(root, f.row, splice(r.i, f.a, f.b, []));
      if (f.row === s.row && f.b <= a) {
        a -= f.b - f.a;
        b -= f.b - f.a;
      }
    }
  }
  const r = findRow(root, s.row);
  if (!r) return d;
  if (s.k === 'sup') {
    const y = fn('sup', row(x));
    return settle(root, r.id, splice(r.i, a, a, [y]), x, a + 1);
  }
  if (s.k === 'on' && h.p.wrap !== undefined) {
    const w = x.map((q, n) => (n === x.length - 1 ? fill(q, h.p.wrap ?? 0, r.i.slice(a, b)) : q));
    return settle(root, r.id, splice(r.i, a, b, w), w, a + w.length);
  }
  const L = r.i[a - 1],
    R = r.i[b],
    first = x[0],
    end = x[x.length - 1];
  /* 数字のボタンを数の隣に落としたら、打ったときと同じく 1 つの数につなげる */
  if (s.k === 'gap' && !h.from && x.length === 1 && first.t === 'd')
    return first.c === '.' && !dotOk(r.i, a)
      ? d
      : { root: setRow(root, r.id, splice(r.i, a, b, x)), pos: { row: r.id, at: a + 1 }, sel: null };
  /* ほかの数は、隣の数とつながらないように間に掛け算を入れる */
  const y = [
    ...(s.k === 'gap' && first?.t === 'd' && L?.t === 'd' ? [{ id: -1, t: 'op', c: '*' } as Item] : []),
    ...x,
    ...(s.k === 'gap' && end?.t === 'd' && R?.t === 'd' ? [{ id: -1, t: 'op', c: '*' } as Item] : []),
  ].map((q) => (q.id === -1 ? copy([q])[0] : q));
  return settle(root, r.id, splice(r.i, a, b, y), x, a + y.length);
}
/** 部品 id を持ち上げる範囲。数は 1 つの数ごと、ほかは部品 1 つ */
export function grab(root: Row, id: number): Sel | null {
  const f = findItem(root, id);
  if (!f) return null;
  const [a, b] = unit(f.row.i, f.at);
  return { row: f.row.id, a, b };
}
/** 押した部品を含む項の範囲 */
export function term(root: Row, id: number): Sel | null {
  const f = findItem(root, id);
  if (!f) return null;
  const [a, b] = termAt(f.row.i, f.at);
  return { row: f.row.id, a, b };
}
/** 足りない値の場所か。演算の隣や、土台のない累乗の手前 */
export const missing = (i: readonly Item[], n: number): boolean => {
  const L = i[n - 1],
    R = i[n];
  if (!i.length) return true;
  if (isPost(R)) return !L || isOp(L);
  if (R?.t === 'op') return n === 0 ? R.c === '*' : isOp(L) && R.c === '*';
  return !R && isOp(L);
};
