import { mod, P, r1 } from '../draw';

export const loop = 5.4;

/* ドップラー効果: 右へ走る救急車（マッハ 0.5）が 0.18 秒ごとに出した波面。円の中心は出したときのサイレンの位置に残る。
   横長のカードでは x = −25〜145 が見えるので、その外まで走り、前の周の波は次の周の初めにも広がり続ける */
const V = 40,
  C = 80,
  X1 = -48,
  GY = 43,
  SY = 21,
  X0 = 48.5;
export function art(t: number): string {
  const u = mod(t + (X0 - X1) / V, loop),
    x = X1 + V * u,
    dT = 0.18,
    q = mod(u, dT);
  let w = '';
  for (let k = 0; k < 11; k++) {
    const age = q + k * dT,
      r = C * age,
      cx = X1 + V * mod(u - age, loop),
      o = Math.min(1, 1.05 - age / 1.9);
    if (o < 0.05 || r < 4) continue;
    w += `<circle class="b" cx="${r1(cx)}" cy="${SY}" r="${r1(r)}" opacity="${Math.round(o * 100) / 100}"/>`;
  }
  const car =
    P('fs', 'M-15 -3.5V-16.5Q-15 -18.5 -13 -18.5H5Q7 -18.5 8 -17L12 -10.5L15.5 -9Q16.5 -8.5 16.5 -7V-3.5Z') +
    P('c', 'M2 -15H6L9 -10H2Z') +
    P('kr w', 'M-14 -7.8H15') +
    P('ka', 'M-2.5 -19.5v-1.5q0 -2 2 -2h1q2 0 2 2v1.5Z') +
    '<circle class="fs" cx="-8.5" cy="-3.3" r="3.3"/><circle class="fs" cx="9.5" cy="-3.3" r="3.3"/>';
  const px = 104;
  return (
    `<svg x="-26" y="0" width="172" height="42.5" viewBox="-26 0 172 42.5">${w}</svg>` +
    P('c', `M-26 ${GY}H146`) +
    P('hd', `M${px - 4} 21h8v21h-8Z`) +
    `<circle class="fa" cx="${px}" cy="24.5" r="2.8"/>` +
    P('a', `M${px} 29V36M${px - 3.2} ${GY - 1}L${px} 36L${px + 3.2} ${GY - 1}M${px - 3.5} 34L${px} 30L${px + 3.5} 34`) +
    `<g transform="translate(${r1(x)} ${GY})">${car}</g>`
  );
}
