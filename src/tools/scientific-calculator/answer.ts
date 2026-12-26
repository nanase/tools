/** 式の列から答えを求め、画面に出す形にする */
import * as B from './big';
import { CalcError, calc, type Env, type Val, WHY } from './calc';
import { exactForm, html, type Mode, plainText, type Shown, show, whole } from './format';
import { type Ast, hasHole, hasTrig, names, parse, prune } from './parse';
import { type Item, type Row, row } from './rows';

export type Ans =
  | { t: 'none' }
  /** part なら、空きを除いた途中までの答え */
  | { t: 'ok'; v: Val; part: boolean; trig: boolean }
  | { t: 'err'; msg: string; at: number };

/** 丸めた値どうしが打ち消し合って残った誤差か。値の桁を落とすだけで大きく変わるなら、誤差とみなす */
function noise(a: Ast, env: Env, v: Val): boolean {
  if (v.x || B.isZero(v.b) || B.lead(v.b) > -20) return false;
  try {
    const w = calc(a, { ...env, cut: 38 });
    return B.cmp(B.absB(B.sub(v.b, w.b, 60)), B.absB(B.div(v.b, B.big(2n), 60))) > 0;
  } catch {
    return false;
  }
}
export function solve(r: Row, env: Env): Ans {
  const a = parse(r),
    open = hasHole(a),
    q: Ast | null = open ? prune(a) : a;
  if (!q) return { t: 'none' };
  try {
    const v = calc(q, env);
    return { t: 'ok', v: noise(q, env, v) ? { x: null, b: B.ZERO } : v, part: open, trig: hasTrig(q) };
  } catch (e) {
    if (e instanceof CalcError) return { t: 'err', msg: WHY[e.why], at: e.at };
    throw e;
  }
}
export const uses = (r: Row): Set<string> => names(parse(r));
export interface Fmt {
  digits: number;
  mode: Mode;
}
interface View {
  q: Shown;
  /** 「=」か「≒」 */
  sign: string;
  h: string;
  exact: string | null;
  whole: string | null;
  plain: string;
}
export function view(v: Val, f: Fmt): View {
  const q = show(v, f.digits, f.mode),
    abs = (n: bigint): bigint => (n < 0n ? -n : n),
    /* 読める長さの分数と根号だけを添える。0.75 のように割り切れる答えは、短い分数に限る */
    long = !!v.x?.some((t) => abs(t.n) > (q.eq ? 999n : 99999n) || t.d > (q.eq ? 100n : 9999n) || t.s > 9999n);
  return {
    q,
    sign: q.eq ? '=' : '≒',
    h: html(q),
    exact: long ? null : exactForm(v),
    whole: whole(v, q),
    plain: plainText(q),
  };
}
/** 保存のための値 */
type Packed = { b: [string, number]; x?: [string, string, string, number, number][] };
export const packVal = (v: Val): Packed => ({
  b: [v.b.m.toString(), v.b.e],
  ...(v.x && {
    x: v.x.map((t) => [`${t.n}`, `${t.d}`, `${t.s}`, t.k, t.j] as [string, string, string, number, number]),
  }),
});
export const unpackVal = (p: Packed): Val => ({
  b: { m: BigInt(p.b[0]), e: p.b[1] },
  x: p.x ? p.x.map(([n, d, s, k, j]) => ({ n: BigInt(n), d: BigInt(d), s: BigInt(s), k, j })) : null,
});
/** 保存のための式。答えの部品の値も、丸めずに残す */
type PackedItem = [string, (string | Packed)?, PackedItem[][]?];
export const packRow = (r: Row): PackedItem[] =>
  r.i.map(
    (x): PackedItem =>
      x.t === 'd' || x.t === 'op'
        ? [x.t, x.c]
        : x.t === 'k'
          ? ['k', x.k]
          : x.t === 'v'
            ? ['v', packVal(x.v)]
            : x.t === 'fact'
              ? ['fact']
              : ['fn', x.f, x.a.map(packRow)],
  );
export const unpackRow = (p: unknown): Row =>
  row(
    (p as PackedItem[]).map(([t, v, a]): Item => {
      const id = row().id;
      if (t === 'v') return { id, t, v: unpackVal(v as Packed), s: '' };
      if (t === 'fn') return { id, t, f: v as 'sup', a: (a ?? []).map(unpackRow) };
      if (t === 'fact') return { id, t };
      return (t === 'k' ? { id, t, k: v } : { id, t, c: v }) as Item;
    }),
  );
/** 答えの字を、入りきる大きさまで縮める */
export function fitAnswer(ans: HTMLElement): void {
  const b = ans.querySelector<HTMLElement>('.sci-val');
  if (!b) return;
  b.style.fontSize = '';
  const others = [...ans.children].filter((c) => c !== b).reduce((w, c) => w + (c as HTMLElement).offsetWidth + 12, 0),
    s = (ans.clientWidth - others) / b.offsetWidth;
  if (s < 1) b.style.fontSize = `${Math.max(15, Number.parseFloat(getComputedStyle(b).fontSize) * s * 0.98)}px`;
}
