import { mod, P, r1 } from '../draw';

export const loop = 1.2;

/* ドップラー効果: 道路を右へ走る音源（マッハ 0.5）の波面。前で詰まり後ろで広がる。波面はストロボのようにゆっくり広がる */
export function art(t: number): string {
  const g = 8,
    ph = mod(t / 1.2, 1),
    sx = 78;
  let s = P('c d', 'M4 24H116');
  for (let k = 0; k < 7; k++) {
    const a = (k + ph) * g,
      u = (k + ph) / 7;
    s += `<circle class="b" cx="${r1(sx - 0.5 * a)}" cy="24" r="${r1(a)}" opacity="${r1(Math.min(1, u * 8) * (1 - u))}"/>`;
  }
  return `${s}<path class="fc" d="M${sx - 4} 22h8v4h-8Z"/><circle class="fa" cx="104" cy="38" r="2.2"/>`;
}
