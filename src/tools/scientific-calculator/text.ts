/** 式と文字の行き来。コピーした式を、そのまま貼り付けて元に戻せる */

import { CONSTS, constOf } from './consts';
import { plainText, show } from './format';
import { chainStart, cst, dig, type Fn, fact, fn, type Item, op, type Row, row, SLOTS } from './rows';

const PREFIX = new Set<string>(Object.keys(SLOTS).filter((k) => !['frac', 'sup', 'par'].includes(k)));
/** 文字での関数の名前 */
const NAMES: Record<string, Fn> = {
  ...Object.fromEntries([...PREFIX].map((k) => [k, k as Fn])),
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  log10: 'log',
  lg: 'log',
  '√': 'sqrt',
  '∛': 'root',
  cbrt: 'root',
};
const WORDS: Record<string, string> = { pi: 'pi', π: 'pi', ...Object.fromEntries(CONSTS.map((c) => [c.s, c.k])) };

/* ---------- 書き出す ---------- */
export function toText(r: Row): string {
  let s = '';
  r.i.forEach((x, n) => {
    const p = r.i[n - 1];
    switch (x.t) {
      case 'd':
        s += p && p.t !== 'd' && p.t !== 'op' ? `*${x.c}` : x.c;
        break;
      case 'op':
        s += x.c;
        break;
      case 'fact':
        s += '!';
        break;
      case 'k':
      case 'v': {
        const t = x.t === 'k' ? (constOf(x.k)?.s ?? x.k) : `(${plainText(show({ x: x.v.x, b: x.v.b }, 30, 'std'))})`;
        s += (p && p.t !== 'op' ? '*' : '') + t;
        break;
      }
      case 'fn': {
        const a = x.a.map(toText);
        if (x.f === 'sup') s += `^(${a[0]})`;
        else {
          if (p && p.t !== 'op') s += '*';
          s += x.f === 'frac' ? `((${a[0]})/(${a[1]}))` : x.f === 'par' ? `(${a[0]})` : `${x.f}(${a.join(',')})`;
        }
      }
    }
  });
  return s;
}

/* ---------- 読み込む ---------- */
/** 全角や別の書き方をそろえる */
const plainify = (s: string): string =>
  s
    .normalize('NFKC')
    .replace(/[−–—‐]/g, '-')
    .replace(/[×·⋅∙•]/g, '*')
    .replace(/÷/g, '/')
    .replace(/\*\*/g, '^')
    /* 2 つの引数を取る関数があれば、カンマは引数の区切り */
    .replace(/^(?!.*(logb|root|npr|ncr|mod|gcd|lcm)).*$/s, (q) => q.replace(/(\d),(?=\d{3}(?!\d))/g, '$1'))
    .replace(/[=≒].*$/s, '')
    .replace(
      /[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g,
      (q) =>
        `^(${[...q]
          .map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹⁻'.indexOf(c))
          .map((n) => (n > 9 ? '-' : n))
          .join('')})`,
    );

/** 文字から作った部品の列。読めない所があれば null。known は、使ってよい文字の名前 */
export function fromText(src: string, known: ReadonlySet<string> = new Set()): Item[] | null {
  /* NFKC は上付きの数字をふつうの数字に変えるので、先に直す */
  const s = plainify(
    src.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (q) => {
      const n = [...q].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹⁻'.indexOf(c)).map((v) => (v > 9 ? '-' : v));
      return `^(${n.join('')})`;
    }),
  );
  let p = 0;
  const skip = (): void => {
    while (/\s/.test(s[p] ?? '')) p++;
  };
  /** 「(…)」の中か、続く 1 項 */
  function arg(): Item[] | null {
    skip();
    let sg: Item[] = [];
    if (s[p] === '-' || s[p] === '+') sg = [op(s[p++] as '-')];
    const v = one();
    return v && [...sg, ...v];
  }
  /** ^ の後ろ。2^3^2 は 2^(3^2) と読む */
  function exponent(): Item[] | null {
    const v = arg();
    skip();
    if (!v || s[p] !== '^') return v && [...strip(v)];
    p++;
    const u = exponent();
    return u && [...v, fn('sup', row(u))];
  }
  /** 数・文字・関数・括弧の 1 つ */
  function one(): Item[] | null {
    skip();
    const rest = s.slice(p),
      n = /^(\d+\.?\d*|\.\d+)(?:[eE]([+-]?\d+))?/.exec(rest);
    if (n) {
      p += n[0].length;
      const d = [...n[1]].map(dig);
      if (!n[2]) return d;
      const e = n[2].replace('+', ''),
        q = [...(e[0] === '-' ? [op('-')] : []), ...[...e.replace('-', '')].map(dig)];
      return [...d, op('*'), dig('1'), dig('0'), fn('sup', row(q))];
    }
    if (s[p] === '(') {
      p++;
      const v = list(')');
      return v && [fn('par', row(v))];
    }
    if (s[p] === '|') {
      p++;
      const v = list('|');
      return v && [fn('abs', row(v))];
    }
    const w = /^([\p{L}_][\p{L}_\d]*|[√∛])/u.exec(rest)?.[0];
    if (!w) return null;
    /* 長い名前から順に探す。「2pi」「xsin(x)」のように続けて書いたものも読む */
    for (let k = w.length; k > 0; k--) {
      const q = w.slice(0, k),
        f = Object.hasOwn(NAMES, q) ? NAMES[q] : undefined;
      if (f) {
        p += k;
        if (SLOTS[f] === 1) {
          const v = arg();
          return v && [fn(f, row(strip(v)))];
        }
        if (q === 'cbrt' || q === '∛') {
          const v = arg();
          return v && [fn('root', row([dig('3')]), row(strip(v)))];
        }
        skip();
        if (s[p] !== '(') return null;
        p++;
        const a = list(','),
          b = a && list(')');
        return a && b && [fn(f, row(a), row(b))];
      }
      if (q === 'exp') {
        p += k;
        const v = arg();
        return v && [cst('e'), fn('sup', row(strip(v)))];
      }
      if (known.has(q)) {
        p += k;
        return [cst(q)];
      }
      if (Object.hasOwn(WORDS, q)) {
        p += k;
        return [cst(WORDS[q])];
      }
    }
    return null;
  }
  /** end までを読む。/ は、手前の項を分子にした分数にする */
  function list(end: string): Item[] | null {
    const out: Item[] = [];
    for (;;) {
      skip();
      const c = s[p];
      if (c === undefined) return end === '' || end === ')' ? out : null;
      if (c === end) {
        p++;
        return out;
      }
      if (c === '+' || c === '-' || c === '*') {
        p++;
        out.push(op(c));
      } else if (c === '!') {
        p++;
        out.push(fact());
      } else if (c === '^') {
        p++;
        const v = exponent();
        if (!v) return null;
        out.push(fn('sup', row(v)));
      } else if (c === '/') {
        p++;
        /* 「2π/3」は 2π を分子に、「1/2π」は 2π を分母に入れる。省略した掛け算を割り算より先に扱う */
        const a = chainStart(out, out.length),
          v = arg();
        if (!v) return null;
        for (;;) {
          skip();
          const o = s[p];
          if (o === '!') {
            p++;
            v.push(fact());
          } else if (o === '^') {
            p++;
            const u = exponent();
            if (!u) return null;
            v.push(fn('sup', row(u)));
          } else if (o === undefined || o === end || o === '|' || o === ')' || '+-*/,'.includes(o)) break;
          else {
            const u = one();
            if (!u || (u[0]?.t === 'd' && v[v.length - 1]?.t === 'd')) return null;
            v.push(...u);
          }
        }
        const top = out.splice(a);
        out.push(fn('frac', row(strip(top)), row(strip(v))));
      } else {
        const v = one();
        if (!v) return null;
        /* 空白で区切った 2 つの数は、つなげるか掛けるか決められない */
        if (v[0]?.t === 'd' && out[out.length - 1]?.t === 'd') return null;
        out.push(...v);
      }
    }
  }
  const out = list('');
  return out && p >= s.length && out.length ? out : null;
}
/** 全体を囲む括弧を外す */
const strip = (i: Item[]): readonly Item[] => {
  const x = i[0];
  return i.length === 1 && x.t === 'fn' && x.f === 'par' ? x.a[0].i : i;
};
