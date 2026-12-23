/** 部品をはめる場所。画面の位置は扱わず、式のどこにどう入るかだけを決める */
import { add, clone, type E, find, hole, kids, mapKids, mul, parentOf, pow, remove, swap, tidy } from './expr';
import type { Tile } from './parts';

/** 空きに入れる・重ねて包むか置き換える・左右に掛ける（足し算なら足す）・右上で累乗にする・動かす前の場所に戻す */
export type Kind = 'fill' | 'on' | 'L' | 'R' | '^' | 'back';
export interface Site {
  k: Kind;
  id: number;
}
/** 持っている部品。from があれば、式の中の部品を動かしている */
export interface Held {
  e: E;
  /** 中に空きがあり、ほかの部品を包めるか */
  w: boolean;
  plus: boolean;
  from?: number;
}
export const heldTile = (t: Tile): Held => ({ e: t.make(), w: !!t.w, plus: t.k === 'add' });

/** 持っている部品を抜いた式 */
export const without = (root: E, h: Held): E => (h.from ? remove(root, h.from) : root);
/** 押せる部品か。和・積・累乗は、それ自身を表す記号がない */
const solid = (e: E): boolean => e.t !== 'add' && e.t !== 'mul' && e.t !== 'pow';

/**
 * はめられる場所を並べる。動かす前の場所と、今と同じ式になる場所も残す。外すと、そこで離した部品が隣の場所に入る。
 * 包めない部品は、中身のある関数には重ねられない。置き換えると中身ごと消えるため
 */
export function sites(root: E, h: Held): Site[] {
  const out: Site[] = [],
    base = without(root, h),
    moving = h.from ? find(root, h.from) : null;
  const put = (k: Kind, id: number): void => {
    if (find(base, id) && !(moving && find(moving, id))) out.push({ k, id });
  };
  /* L・R: 左・右に掛け算で足せるか。term: 足し算の項を足せるか */
  const walk = (e: E, L: boolean, R: boolean, term: boolean): void => {
    if (e.t === 'hole') put('fill', e.id);
    else if (solid(e) && (h.w || !kids(e).length)) put('on', e.id);
    if (e.t !== 'add' && e.t !== 'mul' && e.t !== 'div' && !h.plus) {
      if (L) put('L', e.id);
      if (R) put('R', e.id);
    }
    if (e.t === 'n' || e.t === 'num' || e.t === 'log') {
      const p = parentOf(root, e.id);
      if (!(p?.t === 'pow' && p.b.id === e.id)) put('^', e.id);
    }
    if (h.plus && term) put('R', e.id);
    switch (e.t) {
      case 'mul':
        e.a.forEach((c, i) => {
          walk(c, true, R && i === e.a.length - 1, false);
        });
        break;
      case 'add':
        for (const c of e.a) walk(c, true, true, false);
        break;
      case 'pow':
        walk(e.b, false, false, false);
        walk(e.e, true, true, true);
        break;
      case 'div':
        walk(e.p, true, true, false);
        walk(e.q, true, true, false);
        break;
      case 'logb':
        walk(e.b, false, false, false);
        walk(e.x, true, false, false);
        break;
      case 'log':
      case 'sqrt':
      case 'lstar':
        walk(e.x, true, false, false);
        break;
      case 'alpha':
        walk(e.x, true, true, true);
        break;
      case 'fact':
        walk(e.x, false, false, false);
    }
  };
  walk(root, true, true, true);
  if (h.from) out.push({ k: 'back', id: h.from });
  return out;
}

/** 部品 y の最初の空きに x を入れる。底を選ぶ対数は、底でなく中身に入れる */
function wrap(y: E, x: E): E {
  if (y.t === 'logb') return { ...y, x };
  let done = false;
  const f = (c: E): E => {
    if (done) return c;
    if (c.t !== 'hole') return mapKids(c, f);
    done = true;
    return x;
  };
  return f(y);
}
/** 持っている部品を場所 s にはめた式 */
export function place(root: E, h: Held, s: Site): E {
  if (s.k === 'back') return root;
  const base = without(root, h),
    x = find(base, s.id);
  if (!x) return base;
  const y = clone(h.e);
  const z =
    s.k === 'fill'
      ? y
      : s.k === 'on'
        ? h.w
          ? wrap(y, x)
          : y
        : s.k === 'L'
          ? mul(y, x)
          : s.k === '^'
            ? pow(x, y)
            : h.plus
              ? add(x, hole())
              : mul(x, y);
  return tidy(swap(base, s.id, z));
}
