import { ease, gbDot, mod, P, r1 } from '../draw';
/** エレベーターの待ち時間: 壁を外したビルで、3 台の箱が代わる代わる 1 階へ来て色ごとの組を運ぶ */
export const loop = 9;
const FH = 10.5,
  G = 45,
  X0 = 56,
  SW = 14;
const y = (f: number): number => G - f * FH;
/** 並ぶ場所 */
const stand = (k: number): number => 44 - (2 - k) * 5;
const man = (c: string, x: number, f: number, o = 1): string =>
  o <= 0
    ? ''
    : `<g opacity="${o.toFixed(2)}">${gbDot(c, x, y(f) - 6.7, 1.6)}${P(c, `M${r1(x - 1.6)} ${r1(y(f) - 0.6)}v-2.6a1.6 1.6 0 0 1 3.2 0v2.6Z`, ' style="opacity:1"')}</g>`;
/** 箱ごとの: 色・着く階・ずれ */
const CARS: [string, string, number, number][] = [
  ['fa', 'a', 2, 1.6],
  ['fb', 'b', 3, 4.6],
  ['fc', 'c', 1, 7.6],
];
/* ビルの断面: 3 台の箱が代わる代わる 1 階へ来て、色ごとの組を運ぶ */
export function art(t: number): string {
  let back = '',
    front = '';
  CARS.forEach(([f, l, to, off], i) => {
    const u = mod(t + off, loop),
      x = X0 + i * SW,
      up = 0.55 * to,
      /* 0〜1 乗る、1〜 上る、降ろす、下る、待つ */
      a = 1 + up,
      b = a + 0.9,
      pos = u < 1 ? 0 : u < a ? to * ease((u - 1) / up) : u < b ? to : to * (1 - ease((u - b) / up)),
      Y = y(pos);
    back += P('c t', `M${x} 3V${r1(Y - 9)}`);
    back +=
      P('hd', `M${x - 5} ${r1(Y - 9)}h10v9h-10Z`) + P(f, `M${x - 5} ${r1(Y - 9)}h10v9h-10Z`, ' style="opacity:.25"');
    for (let k = 0; k < 3; k++) {
      const q = ease((u - k * 0.18) / 0.55),
        w = u > loop - 3.4 ? ease((u - loop + 3.4 - (2 - k) * 0.25) / 1.3) : 0,
        slot = x - 3 + k * 3;
      /* 並んでいる間・乗り込む間 */
      if (w > 0) front += man(f, 4 + (stand(k) - 4) * w, 0, Math.min(1, w * 5));
      else if (u < 1) front += man(f, stand(k) + (slot - stand(k)) * q, 0);
      else if (u < a) front += man(f, slot, pos);
      else if (u < b + 0.9) {
        const e = ease((u - a - (2 - k) * 0.15) / 1.2);
        front += man(f, slot + (112 - slot) * e, to, 1 - Math.max(0, e - 0.75) * 4);
      }
    }
    back += P(l, `M${x - 5} ${r1(Y - 9)}h10v9h-10Z`);
  });
  return (
    P('fc', `M${X0 - 7} 3H${X0 + 3 * SW - 7}V${G}H${X0 - 7}Z`, ' style="opacity:.14"') +
    P('c t', [1, 2, 3].map((f) => `M14 ${y(f)}H${X0 - 7}M${X0 + 3 * SW - 7} ${y(f)}H116`).join('')) +
    P('c', `M4 ${G}H116M14 ${G}V3H116V${G}`) +
    back +
    front
  );
}
