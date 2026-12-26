/** 答えの形: 同じ答えを、分数・循環小数・2 進数などの別の書き方で並べる */
import { $ } from '@lib/ui/dom';
import type { App, Tool } from './app';
import * as B from './big';
import type { Val } from './calc';
import * as X from './exact';
import { numOf } from './fast';
import { exactForm, html, plainText, show } from './format';
import { fn, type Item, num, op, row } from './rows';

const abs = (n: bigint): bigint => (n < 0n ? -n : n);
const comma = (s: string): string => s.replace(/\B(?=(\d{3})+$)/g, ',');
const M = (n: bigint): string => `<mn>${comma(n.toString())}</mn>`;
const frac = (n: bigint, d: bigint): string => `<mfrac>${M(n)}${M(d)}</mfrac>`;
const math = (s: string): string => `<math><mrow>${s}</mrow></math>`;
/** 循環する部分を長くともここまで調べる */
const LOOP = 24;

/** n/d の小数を、循環する部分の両端に点を付けて書く。割り切れるか、長すぎれば null */
function repeating(n: bigint, d: bigint): string | null {
  let q = d,
    pre = 0;
  while (q % 10n === 0n) [q, pre] = [q / 10n, pre + 1];
  while (q % 5n === 0n) [q, pre] = [q / 5n, pre + 1];
  while (q % 2n === 0n) [q, pre] = [q / 2n, pre + 1];
  if (q === 1n) return null;
  let len = 1;
  for (let r = 10n % q; r !== 1n; r = (r * 10n) % q) if (++len > LOOP) return null;
  if (pre > 12) return null;
  const a = abs(n),
    s = (((a % d) * B.p10(pre + len)) / d).toString().padStart(pre + len, '0'),
    c = [...s.slice(pre)],
    dot = (x: string): string => `<span class="sci-f-dot">${x}</span>`;
  c[0] = dot(c[0]);
  if (len > 1) c[len - 1] = dot(c[len - 1]);
  return `${n < 0n ? '−' : ''}${comma((a / d).toString())}.${s.slice(0, pre)}${c.join('')}`;
}
/** 分母が小さく、値の近い分数 */
function near(v: number): [bigint, bigint] | null {
  let [a, b, c, d, x] = [0, 1, 1, 0, Math.abs(v)];
  let best: [number, number] | null = null;
  for (let i = 0; i < 12; i++) {
    const n = Math.floor(x);
    [a, b, c, d] = [c, d, n * c + a, n * d + b];
    if (d > 999 || c > 1e9) break;
    best = [c, d];
    if (Math.abs(c / d - Math.abs(v)) < 1e-15 * Math.abs(v) || x === n) break;
    x = 1 / (x - n);
  }
  return best?.[0] ? [BigInt(best[0]) * (v < 0 ? -1n : 1n), BigInt(best[1])] : null;
}
const mulmod = (a: bigint, b: bigint, m: bigint): bigint => (a * b) % m;
const powmod = (a: bigint, e: bigint, m: bigint): bigint => {
  let r = 1n,
    b = a % m;
  for (let q = e; q; q >>= 1n) {
    if (q & 1n) r = mulmod(r, b, m);
    b = mulmod(b, b, m);
  }
  return r;
};
const BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
/** 素数か。3.3×10²⁴ 未満で正しい */
function prime(n: bigint): boolean {
  if (n < 2n) return false;
  for (const p of BASES) if (n % p === 0n) return n === p;
  let d = n - 1n,
    s = 0;
  while (!(d & 1n)) [d, s] = [d >> 1n, s + 1];
  next: for (const a of BASES) {
    let x = powmod(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let i = 1; i < s; i++) {
      x = mulmod(x, x, n);
      if (x === n - 1n) continue next;
    }
    return false;
  }
  return true;
}
/** 素因数分解。大きくて分けきれなければ null */
export function factor(v: bigint): [bigint, number][] | null {
  if (v < 2n || v > 10n ** 18n) return null;
  const m = new Map<bigint, number>(),
    add = (p: bigint): void => void m.set(p, (m.get(p) ?? 0) + 1);
  let n = v;
  for (let p = 2n; p < 2000n && p * p <= n; p += p === 2n ? 1n : 2n) while (n % p === 0n) [n] = [n / p, add(p)];
  const split = (q: bigint): boolean => {
    if (q === 1n) return true;
    if (prime(q)) {
      add(q);
      return true;
    }
    const r = X.iroot(q, 2);
    if (r) return split(r) && split(r);
    /* ポラードのロー法。差をまとめて掛けてから最大公約数を取る */
    for (let c = 1n; c < 8n; c++) {
      let [x, y, g, p] = [2n, 2n, 1n, 1n];
      const f = (z: bigint): bigint => (z * z + c) % q;
      for (let i = 1; i < 200000 && g === 1n; i++) {
        x = f(x);
        y = f(f(y));
        p = mulmod(p, abs(x - y) || 1n, q);
        if (i % 64 === 0) g = X.gcd(p, q);
      }
      if (g > 1n && g < q) return split(g) && split(q / g);
    }
    return false;
  };
  return split(n) ? [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)) : null;
}
const SI: Record<number, string> = {
  24: 'Y',
  21: 'Z',
  18: 'E',
  15: 'P',
  12: 'T',
  9: 'G',
  6: 'M',
  3: 'k',
  [-3]: 'm',
  [-6]: 'μ',
  [-9]: 'n',
  [-12]: 'p',
  [-15]: 'f',
  [-18]: 'a',
  [-21]: 'z',
  [-24]: 'y',
};

interface Form {
  nm: string;
  h: string;
  /** コピーする文字 */
  s: string;
  /** 式に入れる部品 */
  make?: () => Item[];
}
export function formsOf(v: Val, digits: number): Form[] {
  const o: Form[] = [],
    r = v.x && X.asRat(v.x),
    n = r && r.d === 1n ? r.n : null,
    q = show(v, digits, 'std'),
    f = numOf(v),
    fr = (a: bigint, b: bigint) => (): Item[] => [
      ...(a < 0n ? [op('-')] : []),
      fn('frac', row(num(abs(a).toString())), row(num(b.toString()))),
    ];
  if (B.isZero(v.b)) return o;
  if (r && r.d > 1n && r.d < 10n ** 12n && abs(r.n) < 10n ** 15n) {
    const m = r.n < 0n ? '<mo>−</mo>' : '',
      a = abs(r.n);
    o.push({ nm: '分数', h: math(m + frac(a, r.d)), s: `${r.n}/${r.d}`, make: fr(r.n, r.d) });
    if (a > r.d)
      o.push({
        nm: '帯分数',
        h: math(`${m}${M(a / r.d)}${frac(a % r.d, r.d)}`),
        s: `${r.n < 0n ? '-' : ''}${a / r.d} ${a % r.d}/${r.d}`,
      });
    const p = repeating(r.n, r.d);
    if (p) o.push({ nm: '循環小数', h: p, s: p.replace(/<[^>]+>/g, '') });
  } else if (v.x && !r) {
    const e = exactForm(v);
    if (e) o.push({ nm: '厳密な値', h: e, s: plainText(q) });
  }
  if ((!r || r.d > 999n) && Math.abs(f) > 1e-3 && Math.abs(f) < 1e6) {
    const p = near(f);
    if (p && p[1] > 0n && (!r || p[1] * 5n < r.d)) {
      const d = Math.abs(Number(p[0]) / Number(p[1]) - f);
      if (d > 0 || r)
        o.push({
          nm: '近似分数',
          h: `${math((p[0] < 0n ? '<mo>−</mo>' : '') + (p[1] === 1n ? M(abs(p[0])) : frac(abs(p[0]), p[1])))}<small class="sci-f-e">誤差 ${html(show({ x: null, b: B.absB(B.sub(v.b, B.div(B.big(p[0]), B.big(p[1]), 60), 60)) }, 2, 'sci'))}</small>`,
          s: `${p[0]}/${p[1]}`,
          make: fr(p[0], p[1]),
        });
    }
  }
  if (!r) {
    const sq = v.x && X.mul(v.x, v.x),
      k = sq && X.asRat(sq);
    if (k && k.d < 10000n && k.n < 1000000n)
      o.push({
        nm: '2 乗した値',
        h: k.d === 1n ? comma(`${k.n}`) : math(frac(k.n, k.d)),
        s: k.d === 1n ? `${k.n}` : `${k.n}/${k.d}`,
      });
  }
  const k = B.lead(v.b);
  if (k >= 4 || k < -2) {
    const c = show(v, Math.min(digits, 10), 'sci');
    o.push({ nm: '指数表記', h: `${c.eq ? '' : '<i class="sci-f-q">≒</i>'}${html(c)}`, s: plainText(c) });
    const e = show(v, Math.min(digits, 10), 'eng');
    if (e.e && SI[e.e])
      o.push({
        nm: 'SI 接頭語',
        h: `${e.eq ? '' : '<i class="sci-f-q">≒</i>'}${e.s} <b class="sci-f-si">${SI[e.e]}</b>`,
        s: `${e.s} ${SI[e.e]}`,
      });
  }
  if (n === null && Math.abs(f) < 1e5 && Math.abs(f) > 1e-3) {
    const t = B.nearest(B.mul(B.absB(v.b), B.big(36000n), 60)),
      a = t / 36000n,
      b = (t / 600n) % 60n,
      c = t % 600n,
      cut = !v.x || !r || (r.n * 36000n) % r.d !== 0n ? '<i class="sci-f-q">≒</i>' : '',
      z = `${f < 0 ? '−' : ''}${a}° ${b}′ ${c / 10n}${c % 10n ? `.${c % 10n}` : ''}″`;
    o.push({ nm: '度分秒', h: cut + z, s: z });
    if (f > 0) {
      const w = `${a} 時間 ${b} 分 ${c / 10n}${c % 10n ? `.${c % 10n}` : ''} 秒`;
      o.push({ nm: '時分秒', h: cut + w, s: w });
    }
  }
  /* 負の数は、大きさの前に符号を付ける */
  const neg = n !== null && n < 0n,
    N = n === null ? null : abs(n);
  if (N !== null && N > 1n) {
    const p = factor(N);
    if (p) {
      const one = p.length === 1 && p[0][1] === 1;
      o.push({
        nm: '素因数分解',
        h:
          one && !neg
            ? '素数'
            : math(
                (neg ? '<mo>−</mo>' : '') +
                  p.map(([a, e]) => (e > 1 ? `<msup>${M(a)}<mn>${e}</mn></msup>` : M(a))).join('<mo>×</mo>'),
              ),
        s: (neg ? '-' : '') + p.map(([a, e]) => (e > 1 ? `${a}^${e}` : `${a}`)).join('*'),
        ...(!one && {
          make: () =>
            p.flatMap(([a, e], i) => [
              ...(neg && !i ? [op('-')] : []),
              ...(i ? [op('*')] : []),
              ...num(`${a}`),
              ...(e > 1 ? [fn('sup', row(num(`${e}`)))] : []),
            ]),
        }),
      });
      if (!one && !neg)
        o.push({
          nm: '約数の個数',
          h: `${p.reduce((s, [, e]) => s * (e + 1), 1)} 個`,
          s: `${p.reduce((s, [, e]) => s * (e + 1), 1)}`,
        });
    }
  }
  if (N !== null && N < 1n << 64n) {
    const g = (s: string, w: number): string => s.replace(new RegExp(`(?=(.{${w}})+$)`, 'g'), ' ').trim();
    for (const [b, nm, w] of [
      [2, '2 進数', 4],
      [8, '8 進数', 3],
      [16, '16 進数', 4],
    ] as const) {
      const s = N.toString(b).toUpperCase(),
        m = neg ? '−' : '';
      o.push({ nm, h: `<span class="sci-f-n">${m}${g(s, w)}</span>`, s: m ? `-${s}` : s });
    }
  }
  return o;
}
export function forms(app: App): Tool {
  const el = $('#sci-f-list');
  let last: Form[] = [];
  function draw(): void {
    const a = app.ans;
    last = a.t === 'ok' ? formsOf(a.v, Math.min(12, app.fmt.digits)) : [];
    el.innerHTML = last.length
      ? last
          .map(
            (f, n) =>
              `<li><span>${f.nm}</span>${f.make ? `<button type="button" class="sci-ref sci-drag" data-new data-ref="${app.reg(`form${n}`, f.make)}">${f.h}</button>` : `<b>${f.h}</b>`}</li>`,
          )
          .join('')
      : `<li class="sci-msg">${a.t === 'ok' ? 'この答えにはほかの表記がありません。' : '式を入力すると、答えをほかの表記で表示します。'}</li>`;
  }
  return { draw };
}
