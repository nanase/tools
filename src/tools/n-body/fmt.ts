/** 数の書き方と、数値の欄の値の並び */

const SUP: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};
const sup = (e: number): string =>
  String(e)
    .split('')
    .map((c) => SUP[c] ?? c)
    .join('');

/** 有効数字 sig 桁。0.001〜10⁵ は小数で、ほかは a×10ⁿ */
export function fmt(x: number, sig = 3): string {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const neg = x < 0,
    a = Math.abs(x);
  let s: string;
  if (a >= 1e-3 && a < 1e5) {
    const d = Math.max(0, sig - 1 - Math.floor(Math.log10(a)));
    s = a.toFixed(Math.min(d, 6));
    if (a >= 1000) s = Number(s).toLocaleString('en-US', { maximumFractionDigits: d });
  } else {
    let e = Math.floor(Math.log10(a)),
      ms = (a / 10 ** e).toFixed(sig - 1);
    if (Number(ms) >= 10) {
      e++;
      ms = (a / 10 ** e).toFixed(sig - 1);
    }
    s = `${ms}×10${sup(e)}`;
  }
  return (neg ? '−' : '') + s;
}

/** 経過時間（1,000 未満は小数 3 桁、以上は 1 桁） */
export function fmtT(t: number): string {
  const a = Math.abs(t);
  return a < 1000 ? t.toFixed(3) : t.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** 星の数の短い書き方（2 千・1 万） */
export const cntLabel = (n: number): string => (n >= 10000 ? `${n / 10000} 万` : `${n / 1000} 千`);

/** #rrggbb に不透明度を付ける */
export function hexA(h: string, a: number): string {
  const n = Number.parseInt(h.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

/** x 以上の 1・2・5 の切りのよい値 */
export function niceStep(x: number): number {
  const e = Math.floor(Math.log10(x)),
    b = x / 10 ** e;
  return (b <= 1 ? 1 : b <= 2 ? 2 : b <= 5 ? 5 : 10) * 10 ** e;
}

/** いちばん近い 1・2・5 の値 */
export function nearest125(v: number): number {
  const e = Math.floor(Math.log10(v)),
    m = v / 10 ** e;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * 10 ** e;
}

/** 1・2・3・5・7 の刻みの並び（質量・時間の速さ） */
export const LIST: readonly number[] = (() => {
  const a: number[] = [];
  for (let e = -8; e <= 12; e++) for (const k of [1, 2, 3, 5, 7]) a.push(+(k * 10 ** e).toPrecision(12));
  return a;
})();

/** 並びの上で k 個進める。今の値が並びの間にあるときは、増やすならすぐ上、減らすならすぐ下を 1 つ目にする */
export function listStep(v: number, k: number, big: boolean, withZero: boolean): number {
  const L = withZero ? [0, ...LIST] : LIST,
    n = k * (big ? 5 : 1),
    eq = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
  const j = L.findIndex((x) => eq(x, v));
  let i: number;
  if (j >= 0) i = j + n;
  else if (n > 0) {
    const u = L.findIndex((x) => x > v);
    i = (u < 0 ? L.length : u) + n - 1;
  } else {
    let d = -1;
    for (let q = 0; q < L.length; q++) if (L[q] < v) d = q;
    i = d + n + 1;
  }
  return L[Math.max(0, Math.min(L.length - 1, i))];
}

/** 対数の目盛りの上の位置（0〜1） */
export const logPos = (v: number, lo: number, hi: number): number =>
  v <= 0 ? 0 : (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo));
