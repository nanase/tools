import { mod, P, r1 } from '../draw';

export const loop = 4.8;

/* 斜め前から見たトランペット: 奥のマウスピースから手前のベルへ。横の長さは縮み、ベルの口は楕円に見える。
   ハ長調の音階（実音は変ロ長調）の指使いで、押したピストンを黄で示す */
const F = [
    [0, 0, 0],
    [1, 0, 1],
    [1, 1, 0],
    [1, 0, 0],
    [0, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
    [0, 0, 0],
  ],
  BX = 88,
  BY = 20.5;
export function art(t: number): string {
  /* 止まっている絵は 1・2 番を押した状態 */
  const v = F[Math.floor(mod(t + 1.2, loop) / 0.6 + 1e-9) % F.length];
  let w = '',
    pist = '';
  for (let k = 0; k < 3; k++) {
    const r = 3 + 5.5 * (k + mod((t * 7) / 4.8 + 0.3, 1)),
      h = 8 + r * 0.48;
    w += P(
      'a',
      `M${r1(BX + 10 + r)} ${r1(BY - h)}Q${r1(BX + 14 + r * 1.15)} ${BY} ${r1(BX + 10 + r)} ${r1(BY + h)}`,
      ` opacity="${r1(Math.min(1, 1.5 - r / 16.5))}"`,
    );
  }
  [33, 40, 47].forEach((x, i) => {
    const y = 9 + 3 * v[i];
    pist +=
      P('c', `M${x} ${y}V14`) +
      P(v[i] ? 'a w' : 'c w', `M${x - 2.6} ${y}H${x + 2.6}`) +
      P('fs', `M${x - 2.6} 14.5h5.2V42.5h-5.2Z`) +
      P('c', `M${x - 2.6} 18.5h5.2M${x - 2.6} 38.5h5.2`);
  });
  return (
    w +
    P('c w', `M8 25H67Q75 25 75 32T67 39H25Q15.5 39 15.5 29.7T25 ${BY}H56`) +
    P('fc', 'M4 21H6Q7 24 10.5 24.2V25.8Q7 26 6 29H4Z') +
    P('fs', `M54 ${BY - 1.3}C70 ${BY - 1.8} 79 ${BY - 5} ${BX} 4V37C79 ${BY + 5} 70 ${BY + 1.8} 54 ${BY + 1.3}Z`) +
    `<ellipse class="fs" cx="${BX}" cy="${BY}" rx="10" ry="16.5"/>` +
    `<g opacity=".35"><ellipse class="fc" cx="${BX}" cy="${BY}" rx="10" ry="16.5"/></g>` +
    `<g opacity=".6"><ellipse class="fc" cx="${BX - 1.6}" cy="${BY}" rx="5" ry="8.6"/></g>` +
    `<ellipse class="fc" cx="${BX - 2.8}" cy="${BY}" rx="2" ry="3.6"/>` +
    pist
  );
}
