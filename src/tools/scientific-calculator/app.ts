/** 追加の機能（t-*.ts）が使う、式と答えの窓口 */
import { type Ans, type Fmt, solve, uses } from './answer';
import type { Val } from './calc';
import { italic } from './consts';
import type { Desk } from './desk';
import { compile, type Num } from './fast';
import { type Ast, hasHole, parse, prune } from './parse';
import { findRow, type Item, mapRows, num, op, type Row, ref, unit } from './rows';

/** 値に付けた名前。名前を変えても式とのつながりが切れないよう、式の中では key（#番号）で指す */
export interface Name {
  key: string;
  nm: string;
}
export interface App {
  desk: Desk;
  names: readonly Name[];
  /** 式の外で決まる値（統計の結果） */
  extra: ReadonlyMap<string, Val>;
  deg: boolean;
  ans: Ans;
  fmt: Fmt;
  /** ドラッグできる値として覚え、data-ref の値を返す */
  reg(k: string, v: Val | (() => Item[])): string;
  /** 名前を作るか探して key を返す */
  name(nm: string): string;
  keep(): void;
  open(tool: string): void;
  /** 保存する値を変えた */
  save(): void;
}
/** 機能の 1 つ。draw は、しまっている間は呼ばない */
export interface Tool {
  draw(): void;
  /** 式を描き終えて、部品の位置を測れるとき */
  place?(): void;
}
export const mainRow = (app: App): Row => app.desk.lines.get('main')?.d.root as Row;
export const nameOf = (app: App, k: string): string | undefined => app.names.find((n) => n.key === k)?.nm;
/** 1 文字の名前は、数学の斜体で書く */
export const face = (nm: string): string => (/^[a-zA-Zα-ω]\d*$/.test(nm) ? italic(nm) : nm.replace(/[<&]/g, ''));

/* ---------- 計算 ---------- */
/** 1 つの数を別の値に替えて計算するときの、替える数 */
export type Target = { t: 'item'; id: number } | { t: 'name'; key: string };
export const same = (a: Target | null, b: Target | null): boolean =>
  !!a && !!b && (a.t === 'item' ? b.t === 'item' && a.id === b.id : b.t === 'name' && a.key === b.key);

/** 名前の値を、使われている順にたどって求める。互いに使い合っている名前は計算しない */
export function answers(app: App, over?: { key: string; v: Val }): Map<string, Ans> {
  const out = new Map<string, Ans>(),
    vars = new Map<string, Val>(app.extra),
    busy = new Set<string>();
  if (over) {
    out.set(over.key, { t: 'ok', v: over.v, part: false, trig: false });
    vars.set(over.key, over.v);
  }
  /** 式 r が使う名前を先に計算する。計算できなければ、その理由を返す */
  const blocked = (id: string, r: Row): string | null => {
    for (const k of uses(r)) {
      if (k[0] === '%' && !vars.has(k)) return '統計のデータがありません。';
      if (k[0] !== '#') continue;
      const nm = face(nameOf(app, k) ?? '');
      if (busy.has(k))
        return k === id
          ? `${nm} の式で ${nm} 自身は使えません。`
          : `${nm} の式と互いに参照し合っているため計算できません。`;
      go(k);
      if (!vars.has(k)) return out.get(k)?.t === 'err' ? `${nm} を計算できません。` : `${nm} の値を入力してください。`;
    }
    return null;
  };
  const go = (id: string): void => {
    if (out.has(id)) return;
    const l = app.desk.lines.get(id);
    if (!l) return;
    busy.add(id);
    const why = blocked(id, l.d.root);
    if (why) {
      out.set(id, { t: 'err', msg: why, at: l.d.root.id });
      busy.delete(id);
      return;
    }
    const a = solve(l.d.root, { deg: app.deg, vars });
    out.set(id, a);
    if (a.t === 'ok') vars.set(id, a.v);
    busy.delete(id);
  };
  for (const id of app.desk.lines.keys()) go(id);
  return out;
}
/** 計算できた名前と、統計の結果の値 */
export function vars(app: App, over?: { key: string; v: Val }): Map<string, Val> {
  const m = new Map(app.extra);
  for (const [k, a] of answers(app, over)) if (a.t === 'ok') m.set(k, a.v);
  return m;
}
/** 数 t を v に替えたときの答え */
export function solveAt(app: App, t: Target, v: Val): Ans {
  const r = mainRow(app);
  if (t.t === 'name') return answers(app, { key: t.key, v }).get('main') ?? { t: 'none' };
  return solve(putItem(r, t.id, [{ id: t.id, t: 'v', v, s: '' }]), { deg: app.deg, vars: vars(app) });
}
/** 空きがあれば、答えと同じく空きを除く */
const filled = (r: Row): Ast => {
  const a = parse(r);
  return hasHole(a) ? (prune(a) ?? a) : a;
};
/** 数 t を x としたときの答えを、倍精度で返す関数 */
export function fastAt(app: App, t: Target | null, x: Num): Num {
  const memo = new Map<string, Num>(),
    busy = new Set<string>(),
    name = (k: string): Num | undefined => {
      if (t?.t === 'name' && t.key === k) return x;
      const e = app.extra.get(k);
      if (e) return () => Number(`${e.b.m}e${e.b.e}`);
      const l = app.desk.lines.get(k);
      if (!l) return k[0] === '#' || k[0] === '%' ? () => Number.NaN : undefined;
      if (busy.has(k)) return () => Number.NaN;
      let f = memo.get(k);
      if (!f) {
        busy.add(k);
        f = compile(filled(l.d.root), { deg: app.deg, name });
        busy.delete(k);
        memo.set(k, f);
      }
      return f;
    };
  return compile(filled(mainRow(app)), { deg: app.deg, name, ...(t?.t === 'item' && { swap: { at: t.id, f: x } }) });
}

/* ---------- 式の中の数 ---------- */
/** 部品 id から始まる数を items に替える。先頭の部品は同じ id のままにする */
const putItem = (r: Row, id: number, items: readonly Item[]): Row => {
  const at = r.i.findIndex((x) => x.id === id);
  if (at < 0) return mapRows(r, (c) => putItem(c, id, items));
  const [a, b] = unit(r.i, at);
  return { ...r, i: [...r.i.slice(0, a), ...items.map((x, n) => (n ? x : { ...x, id })), ...r.i.slice(b)] };
};
/** 数だけの列か。負の符号は付いていてよい */
export const bare = (r: Row): boolean => {
  const q = r.i[0]?.t === 'op' && r.i[0].c === '-' ? r.i.slice(1) : r.i;
  return q.length > 0 && (q.every((x) => x.t === 'd') || (q.length === 1 && q[0].t === 'v'));
};
export interface Knob {
  t: Target;
  /** 見た目 */
  h: string;
  v: number;
  /** 負の数にもできるか。式の途中の数は 0 までにする */
  neg: boolean;
}
const val = (r: Row): number => {
  const n = r.i[0]?.t === 'op',
    q = n ? r.i.slice(1) : r.i,
    x = q[0],
    v = x?.t === 'v' ? Number(`${x.v.b.m}e${x.v.b.e}`) : Number(q.map((c) => (c.t === 'd' ? c.c : '')).join(''));
  return n ? -v : v;
};
/** 動かせる数。式の中の名前を先に、その後に数を並べる */
export function knobs(app: App): Knob[] {
  const out: Knob[] = [],
    seen = new Set<string>(),
    names = (r: Row): void => {
      for (const k of uses(r)) {
        const l = app.desk.lines.get(k);
        if (!l || seen.has(k)) continue;
        seen.add(k);
        if (bare(l.d.root))
          out.push({ t: { t: 'name', key: k }, h: face(nameOf(app, k) ?? ''), v: val(l.d.root), neg: true });
        else names(l.d.root);
      }
    },
    walk = (r: Row, sup = false): void => {
      const one = bare(r),
        /* 指数は、式と同じく右上に小さく書く */
        up = (h: string): string => (sup ? `<sup>${h}</sup>` : h);
      for (let n = 0; n < r.i.length; n++) {
        const x = r.i[n];
        if (x.t === 'fn') for (const c of x.a) walk(c, x.f === 'sup');
        if (x.t !== 'd' && x.t !== 'v') continue;
        const [, b] = unit(r.i, n),
          s =
            x.t === 'v'
              ? ''
              : r.i
                  .slice(n, b)
                  .map((c) => (c.t === 'd' ? c.c : ''))
                  .join(''),
          nx = r.i[b];
        /* 10 の累乗の 10 は動かさない */
        if (!(s === '10' && nx?.t === 'fn' && nx.f === 'sup') && s !== '.') {
          const v = one ? val(r) : x.t === 'v' ? Number(`${x.v.b.m}e${x.v.b.e}`) : Number(s);
          out.push({
            t: { t: 'item', id: x.id },
            h: up(x.t === 'v' ? brief(v) : `${one && v < 0 ? '−' : ''}${s}`),
            v,
            neg: one,
          });
        }
        n = b - 1;
      }
    };
  const r = mainRow(app);
  names(r);
  walk(r);
  return out;
}
/** 数字の並びを部品にする */
export const digits = (s: string): Item[] => (s[0] === '-' ? [op('-'), ...num(s.slice(1))] : num(s));
/** 数 t を書き換える。s は「-1.5」のような小数か、丸めない値 */
export function write(app: App, t: Target, s: string | Val): void {
  const items = typeof s === 'string' ? digits(s) : [ref(s, '')],
    put = (id: string, f: (r: Row) => Row): void => {
      const l = app.desk.lines.get(id);
      if (!l) return;
      const root = f(l.d.root),
        ok = findRow(root, l.d.pos.row);
      l.d = {
        root,
        sel: null,
        pos: ok ? { row: ok.id, at: Math.min(l.d.pos.at, ok.i.length) } : { row: root.id, at: root.i.length },
      };
    };
  app.desk.fresh = false;
  if (t.t === 'name') put(t.key, (r) => ({ ...r, i: items }));
  else
    put('main', (r) => {
      const go = (q: Row): Row => {
        const n = q.i.findIndex((x) => x.id === t.id);
        if (n < 0) return mapRows(q, go);
        if (!bare(q)) return putItem(q, t.id, items);
        /* 符号の後ろの数が、同じ id のままになるようにする */
        const k = items[0].t === 'op' ? 1 : 0;
        return { ...q, i: items.map((x, m) => (m === k ? { ...x, id: t.id } : x)) };
      };
      return go(r);
    });
  app.desk.changed();
}
/** 倍精度の数を、刻み step に合わせた小数にする */
export function dec(v: number, step: number): string {
  const p = Math.max(0, Math.min(60, -Math.floor(Math.log10(step) + 1e-9)));
  if (Math.abs(v) >= 1e15) return BigInt(Math.round(v)).toString();
  const s = v.toFixed(p);
  return (p ? s.replace(/\.?0+$/, '') : s).replace(/^-0$/, '0');
}
/** 1・2・5 の刻みのうち、v 以上で一番小さいもの */
export const nice = (v: number): number => {
  const p = 10 ** Math.floor(Math.log10(v)),
    m = v / p;
  return (m <= 1.0001 ? 1 : m <= 2.0001 ? 2 : m <= 5.0001 ? 5 : 10) * p;
};
/** 目盛りや図の中の短い数 */
export function brief(v: number, n = 4): string {
  if (!Number.isFinite(v)) return '';
  if (v === 0) return '0';
  const a = Math.abs(v),
    m = (s: string): string => s.replace('-', '−');
  if (a >= 1e7 || a < 1e-4) {
    const [x, e] = v.toExponential(Math.min(2, n - 1)).split('e');
    return m(`${+x}×10${[...String(+e)].map((c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c])).join('')}`);
  }
  const s = `${+v.toPrecision(a >= 1000 ? Math.max(n, Math.ceil(Math.log10(a))) : n)}`,
    [i, f] = s.split('.');
  return m(i.replace(/\B(?=(\d{3})+$)/g, ',') + (f ? `.${f}` : ''));
}
