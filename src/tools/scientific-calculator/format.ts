/** 答えの表示。丸めて出しているかどうかも返す */
import * as B from './big';
import type { Val } from './calc';
import type { Exact, Term } from './exact';
import * as X from './exact';

export type Mode = 'std' | 'sci' | 'eng';
export interface Shown {
  /** 「−1,234.5」のような数字。指数があれば仮数 */
  s: string;
  /** 10 の指数。なければ null */
  e: number | null;
  /** 丸めていない */
  eq: boolean;
}
/** 小さい数を小数のまま出す範囲。これより小さければ指数で出す */
const SMALL = -7;

const comma = (s: string): string => s.replace(/\B(?=(\d{3})+$)/g, ',');
/** 数字の並び d（先頭が 10^k の位）を小数にする */
function plain(d: string, k: number): string {
  const s = k < 0 ? '0'.repeat(-k) + d : d.padEnd(k + 1, '0'),
    n = k < 0 ? 1 : k + 1,
    f = s.slice(n).replace(/0+$/, '');
  return comma(s.slice(0, n)) + (f && `.${f}`);
}
export function show(v: Val, digits: number, mode: Mode): Shown {
  const b = B.round(v.b, digits);
  if (B.isZero(b)) return { s: '0', e: null, eq: !!v.x };
  const d = B.absB(b).m.toString().replace(/0+$/, ''),
    k = B.lead(b),
    r = v.x && X.asRat(v.x),
    eq = !!r && (b.e >= 0 ? r.d === 1n && r.n === b.m * B.p10(b.e) : -b.e < 5000 && r.n * B.p10(-b.e) === b.m * r.d),
    m = b.m < 0n ? '−' : '';
  if (mode === 'std' && k >= SMALL && k < Math.max(digits, 1)) return { s: m + plain(d, k), e: null, eq };
  const e = mode === 'eng' ? Math.floor(k / 3) * 3 : k;
  return { s: m + plain(d, k - e), e, eq };
}
/** 指数も含めた 1 行の文字 */
export const text = (q: Shown): string => (q.e === null ? q.s : `${q.s}×10^${String(q.e).replace('-', '−')}`);
/** ほかの所へ貼り付けるための文字。桁の区切りを外し、指数は e で書く */
export const plainText = (q: Shown): string =>
  q.s.replaceAll(',', '').replace('−', '-') + (q.e === null ? '' : `e${q.e}`);
export const html = (q: Shown): string =>
  q.e === null ? q.s : `${q.s}<span class="sci-x10">×10<sup>${String(q.e).replace('-', '−')}</sup></span>`;

/* ---------- 分数・根号・π のままの形 ---------- */
const mn = (v: bigint): string => `<mn>${comma(v.toString())}</mn>`;
const sup = (a: string, n: number): string => (n === 1 ? a : `<msup>${a}<mn>${n}</mn></msup>`);
/** 根号・e・π の部分。上か下か */
function tail(t: Term, up: boolean): string {
  const k = up ? t.k : -t.k,
    j = up ? t.j : -t.j;
  return (
    (up && t.s !== 1n ? `<msqrt>${mn(t.s)}</msqrt>` : '') +
    (j > 0 ? sup('<mi>e</mi>', j) : '') +
    (k > 0 ? sup('<mi>π</mi>', k) : '')
  );
}
const LONG = 24;
/** 小数より分かりやすいときだけ、分数・根号・π の形を MathML で返す */
export function exactForm(v: Val): string | null {
  const x = v.x;
  if (!x?.length || x.length > 3) return null;
  const r = X.asRat(x);
  if (r && r.d === 1n) return null;
  if (x.reduce((n, t) => n + (t.n < 0n ? -t.n : t.n).toString().length + t.d.toString().length, 0) > LONG) return null;
  if (x.some((t) => Math.abs(t.k) > 6 || Math.abs(t.j) > 99)) return null;
  /* 分母をそろえ、1 つの分数にまとめる */
  const d = x.reduce((a, t) => (a / X.gcd(a, t.d)) * t.d, 1n),
    down = x.length === 1 ? tail(x[0], false) : '';
  if (x.length > 1 && x.some((t) => t.k < 0 || t.j < 0)) return null;
  const one = x.length === 1 && x[0].n < 0n,
    /* 根号の項を後ろに置き、正の項から書く */
    ts = [...x].sort((a, b) => Number(a.n < 0n) - Number(b.n < 0n)),
    top = ts
      .map((t, i) => {
        const c = ((t.n < 0n ? -t.n : t.n) * d) / t.d,
          z = tail(t, true);
        return (one || (!i && t.n > 0n) ? '' : `<mo>${t.n < 0n ? '−' : '+'}</mo>`) + (c === 1n && z ? '' : mn(c)) + z;
      })
      .join(''),
    bot = (d === 1n && down ? '' : mn(d)) + down,
    m = one ? '<mo>−</mo>' : '';
  return `<math>${m}${d === 1n && !down ? `<mrow>${top}</mrow>` : `<mfrac><mrow>${top}</mrow><mrow>${bot}</mrow></mfrac>`}</math>`;
}
/** けた数の多い整数の、すべての数字 */
export const whole = (v: Val, q: Shown): string | null => {
  const n = v.x && X.asInt(v.x as Exact);
  return n !== null && !q.eq ? comma(n.toString()) : null;
};
