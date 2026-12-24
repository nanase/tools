/** 列車の間隔と信号 A: 区間の色と信号が、前の列車の動きに合わせて変わる。前後の列車を追って横へ動く */
import { mod, P, r1 } from '../draw';

export const loop = 2.4;
const X0 = 4,
  X1 = 116,
  /** 区間の長さ */
  L = 18.6,
  LEN = 29,
  /** 後ろと前の列車の先頭 */
  REAR = 34,
  FRONT = 115,
  RAIL = 40;

const train = (x: number, u: number, cls: string): string => {
  const a = x - LEN;
  let s =
    P('fs', `M${a} 36.4V24.5H${x - 3.6}Q${x - 1.2} 24.5 ${x - 0.6} 29.5L${x} 33V36.4Z`) +
    P(cls, `M${a} 31.6H${r1(x - 0.3)}L${x} 34H${a}Z`) +
    P('fb', `M${x - 4.4} 26.4H${x - 2.6}L${x - 1.4} 30H${x - 4.4}Z`, ' opacity=".6"') +
    P('c t', `M${a + LEN / 2} 24.5V36.4`) +
    P('c t', `M${a + 7} 24.5L${a + 10} 21.4L${a + 6.4} 18.6M${a + 4} 18.4H${a + 9.5}`);
  for (const w of [2.4, 6.4, 10.4, 16.4, 20.4]) s += P('fc', `M${r1(a + w)} 26.6h2.4v3.4h-2.4Z`, ' style="opacity:.5"');
  for (const w of [3.4, 7.2, 21, 24.8]) {
    const c = r1(a + w),
      q = u * Math.PI * 2;
    s += `<circle class="fs t" cx="${c}" cy="37.8" r="1.9"/>${P('c t', `M${c} 37.8L${r1(c + 1.5 * Math.cos(q))} ${r1(37.8 + 1.5 * Math.sin(q))}`)}`;
  }
  return s;
};
const COLOR = ['s0', 's2', 's3'] as const;

export function art(t: number): string {
  const u = mod(t / loop, 1),
    at = (j: number): number => X0 + (j - u) * L + 3,
    tail = FRONT - LEN;
  let blocks = '',
    signals = '';
  const first = Math.floor((tail - 3 - X0) / L + u);
  for (let j = -1; j < 8; j++) {
    const a = at(j),
      z = at(j + 1),
      x = Math.max(X0, a + 0.9),
      y = Math.min(X1, z - 0.9);
    if (y - x < 0.5) continue;
    const busy = j >= first || (z > REAR - LEN && a < REAR),
      k = busy ? 0 : Math.min(2, first - j);
    blocks += P(`${COLOR[k]} w`, `M${r1(x)} 43.6H${r1(y)}`);
    if (a < X0 + 3 || a > X1 - 3) continue;
    const lamp = [13.2, 9.6, 6][k];
    signals +=
      P('c', `M${r1(a)} ${RAIL}V16`) +
      `<rect class="fs t" x="${r1(a - 3)}" y="2.6" width="6" height="14" rx="3"/>` +
      `<circle cx="${r1(a)}" cy="${lamp}" r="2.1" style="fill:var(--sp${[0, 2, 3][k]});stroke:none"/>`;
  }
  return (
    signals +
    P('c t', `M${X0} 18.2H${X1}`) +
    blocks +
    P('c', `M${X0} ${RAIL}H${X1}`) +
    train(REAR, u * 3, 'fb') +
    train(FRONT, u * 3, 'fc')
  );
}
