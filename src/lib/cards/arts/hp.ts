import { mod, P, r1 } from '../draw';

const STEP = 1.3;
export const loop = 3 * STEP;

/** 値の大きい順の決まりを満たす配列。添字 k の子は 2k+1 と 2k+2 */
const A = [7, 5, 6, 1, 3, 2, 4];
const POS: [number, number][] = [
  [60, 6.6],
  [32, 14.6],
  [88, 14.6],
  [18, 24.6],
  [46, 24.6],
  [74, 24.6],
  [102, 24.6],
];
const R = (v: number): number => r1(1.7 + v * 0.42);
const CX = (i: number): number => 12 + i * 16;

/* 二分ヒープ: 上に木、下に同じ値の配列。丸の大きさが値で、親を黄、2 つの子を青にして両方で示す。
   配列の下の線は、親から子の場所への飛び先。根から順に 3 組を回る */
export function art(t: number): string {
  const v = mod(t / STEP + 0.12, 3),
    k = Math.floor(v),
    kid = [2 * k + 1, 2 * k + 2],
    p = v - k,
    cls = (i: number): string => (i === k ? 'fa' : kid.includes(i) ? 'fb' : 'fc');
  let line = '',
    hot = '',
    s = '';
  for (let i = 1; i < 7; i++) {
    const a = POS[(i - 1) >> 1],
      d = `M${a[0]} ${a[1]}L${POS[i][0]} ${POS[i][1]}`;
    if (kid.includes(i)) hot += d;
    else line += d;
  }
  s += P('c', line) + P('b w', hot);
  A.forEach((q, i) => {
    const at = `cx="${POS[i][0]}" cy="${POS[i][1]}" r="${R(q)}"`;
    s += `<circle class="hd" ${at}/><circle class="${cls(i)}" ${at}/>`;
  });
  s += `<g opacity=".16">${P('fc', 'M4 31.4H116V41H4Z')}</g>`;
  for (const i of [k, ...kid]) s += P(cls(i), `M${CX(i) - 8} 31.4h16v9.6h-16Z`, ' opacity=".25"');
  A.forEach((q, i) => {
    s += `<circle class="${cls(i)}" cx="${CX(i)}" cy="36.2" r="${r1(R(q) * 0.95)}"/>`;
  });
  s += P('c', 'M4 31.4H116V41H4Z') + P('c t', [1, 2, 3, 4, 5, 6].map((i) => `M${4 + i * 16} 31.4V41`).join(''));
  /* 飛び先の線は、親から伸びて 2 つの子に届く */
  const e = Math.min(1, p / 0.12 + 0.05),
    x = CX(k),
    to = x + (CX(kid[1]) - x) * e;
  s += P('b', `M${x} 41V44.9H${r1(to)}${e >= 1 ? 'V41.6' : ''}${to >= CX(kid[0]) ? `M${CX(kid[0])} 44.9V41.6` : ''}`);
  return s;
}
