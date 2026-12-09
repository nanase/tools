import { mod, P, r1 } from '../draw';

export const loop = 3;

export function art(t: number): string {
  /* スペクトログラムの線: 根音は ch1、ほかの音は ch2。上がり続け、山の外に近い上下の端は細い線で描く */
  const X0 = 4,
    X1 = 116,
    Y0 = 4,
    Y1 = 44,
    k = 0.3,
    S = 15,
    sh = mod(Math.floor(t * 12 + 1e-9) / 12, 3) / 3,
    line = (c: number, cls: string): string => {
      const part = (ya: number, yb: number, cl: string): string => {
        const a = Math.max(X0, X0 + (c - ya) / k),
          b = Math.min(X1, X0 + (c - yb) / k);
        return b > a ? P(cl, `M${r1(a)} ${r1(c - k * (a - X0))}L${r1(b)} ${r1(c - k * (b - X0))}`) : '';
      };
      return part(Y1, 36, `${cls} t`) + part(36, 12, cls) + part(12, Y0, `${cls} t`);
    };
  let s = '';
  for (let o = -1; o < 6; o++)
    for (const [f, cls] of [
      [0, 'a'],
      [4 / 12, 'b'],
      [7 / 12, 'b'],
    ] as const)
      s += line(14 + (o - sh - f + 1) * S, cls);
  return s;
}
