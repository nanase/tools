import type { E } from './expr';
import { sup } from './fmt';
import { lval } from './value';

/** ステップの数が lim（常用対数）以下に収まる最大の n */
export function maxN(e: E, lim: number): string {
  if (lval(e, 18) <= lim) return '10<sup>18</sup> 超';
  if (lval(e, 0) > lim) return 'なし';
  let a = 0,
    b = 18;
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    if (lval(e, m) <= lim) a = m;
    else b = m;
  }
  const v = Math.floor(10 ** a + 1e-6);
  if (v < 1e4) return v.toLocaleString('en-US');
  if (v < 1e12) {
    const u = v >= 1e8 ? 1e8 : 1e4;
    return `${Number((v / u).toPrecision(3)).toLocaleString('en-US')} ${u === 1e8 ? '億' : '万'}`;
  }
  return sup(a);
}
