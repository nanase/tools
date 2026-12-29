/** 時刻・位置・速度の点を並べた道と、その間を補う計算 */
import { add, mul, type V } from './vec';

export interface Path {
  t: number[];
  p: V[];
  v: V[];
}

/** T の中で t の手前にある点の番号（終わりの 1 つ前まで） */
export function before(T: readonly number[], t: number): number {
  let a = 0,
    b = T.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (T[m] <= t) a = m;
    else b = m;
  }
  return a;
}

/** 時刻 t の位置。位置と速度から 3 次式で補い、道の前後は端の速度で延ばす */
export function at(s: Path, t: number): V {
  const n = s.t.length - 1;
  if (t <= s.t[0]) return add(s.p[0], s.v[0], t - s.t[0]);
  if (t >= s.t[n]) return add(s.p[n], s.v[n], t - s.t[n]);
  const a = before(s.t, t),
    b = a + 1,
    h = s.t[b] - s.t[a] || 1,
    x = (t - s.t[a]) / h,
    x2 = x * x,
    x3 = x2 * x,
    k = 2 * x3 - 3 * x2 + 1;
  const mid = add(mul(s.p[a], k), s.p[b], 1 - k);
  return add(add(mid, s.v[a], (x3 - 2 * x2 + x) * h), s.v[b], (x3 - x2) * h);
}

/** 時刻 t の速度。at の 3 次式を微分した値 */
export function speedAt(s: Path, t: number): V {
  const n = s.t.length - 1;
  if (t <= s.t[0]) return s.v[0];
  if (t >= s.t[n]) return s.v[n];
  const a = before(s.t, t),
    b = a + 1,
    h = s.t[b] - s.t[a] || 1,
    x = (t - s.t[a]) / h,
    k = (6 * x * x - 6 * x) / h;
  const mid = add(mul(s.p[a], k), s.p[b], -k);
  return add(add(mid, s.v[a], 3 * x * x - 4 * x + 1), s.v[b], 3 * x * x - 2 * x);
}
