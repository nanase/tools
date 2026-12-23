/** 式を、定数倍と増え方の遅い項を落としたオーダーに整理する */
import { add, div, type E, hasHole, isC, kids, log, mapKids, mul, num, pow, same, sqrt, str, tidy } from './expr';
import { cmp, lval } from './value';

/** 数だけの式の値 */
function value(e: E): number {
  switch (e.t) {
    case 'num':
      return e.v;
    case 'add':
      return e.a.reduce((p, c) => p + value(c), 0);
    case 'mul':
      return e.a.reduce((p, c) => p * value(c), 1);
    case 'div':
      return value(e.p) / value(e.q);
    case 'pow':
      return value(e.b) ** value(e.e);
    case 'sqrt':
      return Math.sqrt(value(e.x));
    case 'fact': {
      const v = value(e.x);
      if (v % 1 || v > 20) break;
      let p = 1;
      for (let i = 2; i <= v; i++) p *= i;
      return p;
    }
  }
  return 10 ** lval(e, 0);
}
/** 定数の計算だけをし、大きさを変えない。桁あふれする部分は元の形のまま残す */
function exact(e: E): E {
  const x = tidy(mapKids(e, exact));
  if (x.t === 'num' || x.t === 'n' || x.t === 'hole') return x;
  if (kids(x).every(isC)) {
    const v = value(x);
    return v < 1e15 ? num(Number(v.toPrecision(12))) : x;
  }
  if (x.t === 'mul' || x.t === 'add') {
    const c = x.a.filter(isC),
      r = x.a.filter((q) => !isC(q));
    if (x.t === 'mul' && c.some((q) => q.v === 0)) return num(0);
    const v = x.t === 'mul' ? c.reduce((p, q) => p * q.v, 1) : c.reduce((p, q) => p + q.v, 0);
    return tidy({ ...x, a: v === (x.t === 'mul' ? 1 : 0) ? r : [num(v), ...r] });
  }
  if (x.t === 'pow' && isC(x.e) && x.e.v === 1) return x.b;
  if (x.t === 'pow' && isC(x.b) && x.b.v === 0) return num(0);
  return x;
}
/** 因子を「底の式 → 指数」にまとめる */
function factors(e: E): [E, number][] {
  if (e.t === 'mul') {
    const m = new Map<string, [E, number]>();
    for (const c of e.a.flatMap(factors)) {
      const k = str(c[0]),
        p = m.get(k);
      m.set(k, [c[0], (p?.[1] ?? 0) + c[1]]);
    }
    return [...m.values()];
  }
  if (isC(e)) return [];
  if (e.t === 'pow' && isC(e.e)) return factors(e.b).map(([b, k]) => [b, k * (e.e as { v: number }).v]);
  if (e.t === 'sqrt') return factors(e.x).map(([b, k]) => [b, k / 2]);
  if (e.t === 'div') return factors(mul(e.p, pow(e.q, num(-1))));
  return [[e, 1]];
}
/** 累乗・対数・指数の順に並べる */
const rank = (e: E): number => (e.t === 'n' ? 0 : e.t === 'log' ? 2 : 1);
function build(f: [E, number][]): E {
  const s = [...f].sort((p, q) => rank(p[0]) - rank(q[0])),
    p = join(s),
    q = join(s.map(([b, k]) => [b, -k]));
  return q.t === 'num' ? p : div(p, q);
}
/** 元の式に書かれている数。計算で出た指数だけを丸め、書かれた数はそのまま残す */
let given = new Set<number>(),
  frac = false,
  /** 丸めずに整理する。元の式と値を比べるときに使う */
  raw = false;
const hasDiv = (e: E): boolean => e.t === 'div' || kids(e).some(hasDiv);
const nums = (e: E): number[] => (e.t === 'num' ? [e.v] : kids(e).flatMap(nums));
/** 小数第 3 位まで、小さい数は有効数字 3 桁に丸める */
const short = (v: number): number => Number(v < 0.1 ? v.toPrecision(3) : v.toFixed(3));
/** 指数を式にする。元の式に割り算があれば、1/3 や 4/3 のような指数は分数で書く */
function expo(k: number): E {
  const g = Number(k.toFixed(9));
  if (raw) return num(k);
  if (given.has(g)) return num(g);
  if (k % 1 && frac)
    for (let q = 3; q < 10; q++)
      if (Math.abs(k * q - Math.round(k * q)) < 1e-8) return div(num(Math.round(k * q)), num(q));
  return num(short(k));
}
/** 指数が正の因子の積 */
function join(f: [E, number][]): E {
  const out: E[] = [];
  for (const [b, k0] of f) {
    const k = Number(k0.toFixed(9));
    if (k < 1e-6) continue;
    if (k === 1) out.push(b);
    else if (k % 1 === 0.5 && !given.has(k)) {
      const w = Math.floor(k);
      if (w === 1) out.push(b);
      else if (w > 1) out.push(pow(b, num(w)));
      out.push(sqrt(b));
    } else out.push(pow(b, expo(k)));
  }
  return out.length ? tidy(mul(...out)) : num(1);
}

/** 定数倍と、増え方の遅い項を落とした式 */
export function order(e: E): E {
  given = new Set(nums(e));
  frac = hasDiv(e);
  return big(exact(e));
}
/** 項も定数倍も落とさず、書き方だけを変えて order の形になるか */
export function kept(e: E): boolean {
  raw = true;
  const o = order(e);
  raw = false;
  return (
    same(o, e) ||
    [0.5, 1, 2, 3].every((n) => {
      const x = lval(e, n),
        y = lval(o, n);
      return x === y || Math.abs(x - y) < 1e-9 * Math.max(1, Math.abs(x));
    })
  );
}
function big(e: E): E {
  switch (e.t) {
    case 'num':
      return num(1);
    case 'add':
      return e.a.map(big).reduce((p, c) => (cmp(c, p) > 0 ? c : p));
    case 'mul':
      return build(factors(mul(...e.a.map(big))));
    case 'div':
      return build(factors(div(big(e.p), big(e.q))));
    case 'logb':
      if (!isC(e.b)) return big(div(log(e.x), log(e.b)));
      /* 底が 1 以下の log は 0 とみなす */
      return e.b.v > 1 ? biglog(big(e.x), e.x) : num(1);
    case 'lstar':
    case 'alpha':
      return isC(e.x) ? num(1) : e;
    case 'sqrt':
      return build(factors(sqrt(big(e.x))));
    case 'log':
      return biglog(big(e.x), e.x);
    case 'fact':
      return isC(e.x) ? num(1) : e;
    case 'pow': {
      if (isC(e.e)) return build(factors(pow(big(e.b), e.e)));
      if (!isC(e.b)) return e;
      let b = e.b.v,
        rest: E = e.e;
      if (b === 1) return num(1);
      /* 指数の定数の項は定数倍になる */
      if (rest.t === 'add') rest = tidy(add(...rest.a.filter((q) => !isC(q))));
      if (rest.t === 'mul') {
        const c = rest.a.filter(isC).reduce((p, q) => p * q.v, 1);
        const y = b ** c;
        if (Math.abs(y - Number(y.toFixed(3))) > 1e-9) return e;
        b = raw ? y : Number(y.toFixed(3));
        rest = tidy(mul(...rest.a.filter((q) => !isC(q))));
      }
      if (rest.t === 'log') return build(factors(pow(big(rest.x), num(Math.log2(b)))));
      if (rest.t === 'div' && isC(rest.q)) {
        b **= 1 / rest.q.v;
        rest = rest.p;
        /* √2 や 2 の 3 乗根のように丸めが要る底は、元の形で見せる */
        if (!given.has(b) && Math.abs(b - Number(b.toFixed(3))) > 1e-9) return e;
      }
      return b < 1e6 ? pow(num(raw || given.has(b) || b === Math.E ? b : short(b)), rest) : e;
    }
    default:
      return e;
  }
}
/** log の中身 x（整理済み）の対数の増え方。積は和、累乗は定数倍に分かれる */
function biglog(x: E, inner: E): E {
  /* 中身が 1 以下へ減っていく log は 0 とみなす */
  if (isC(x) || lval(inner, 300) <= 0) return num(1);
  const f = factors(x);
  const parts = f.map(([b]) =>
    b.t === 'fact' ? big(mul(b.x, log(b.x))) : b.t === 'pow' ? (isC(b.b) ? big(b.e) : big(mul(b.e, log(b.b)))) : log(b),
  );
  return parts.length ? parts.reduce((p, c) => (cmp(c, p) > 0 ? c : p)) : log(inner);
}

/** 値はそのままで、指数の計算などで短く書ける形（n の log 3 乗 → n の 1.585 乗）。なければ null */
export function plain(e: E): E | null {
  if (hasHole(e)) return null;
  const o = order(e);
  return str(o).length < str(e).length && kept(e) ? o : null;
}
