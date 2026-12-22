import { fx, P, r1, TAU } from '../draw';

export const loop = 3;

/* PCM: 同じ波を 4・3・2 ビットに丸めた 3 つの階段。段はページと同じく 0 を含む。下の 4 つのマスは使うビットの数。青い線は丸める前の波 */
const CY = 19.5,
  A = 21,
  W = 33;
export function art(t: number): string {
  let s = '';
  [4, 3, 2].forEach((n, i) => {
    const x0 = 4 + i * 39.5,
      m = 2 ** (n - 1),
      v = (x: number): number => 0.72 * Math.sin((TAU * (x - x0)) / W - (TAU * t) / loop),
      y = (x: number): number => r1(CY - (A * Math.round(v(x) * m)) / m);
    let d = '',
      last = NaN;
    for (let k = 0; k < 66; k++) {
      const x = x0 + (k * W) / 66,
        h = y(x + W / 132);
      if (h !== last) d += k ? `H${r1(x)}V${h}` : `M${r1(x)} ${h}`;
      last = h;
    }
    d += `H${r1(x0 + W)}`;
    let on = '',
      off = '';
    for (let b = 0; b < 4; b++) {
      const q = `M${r1(x0 + 1.5 + b * 7.8)} 39.5h6.6v5h-6.6Z`;
      if (b < n) on += q;
      else off += q;
    }
    s +=
      P('fa', `${d}V${CY}H${r1(x0)}Z`, ' opacity=".3"') +
      P(
        'b t',
        fx((x) => CY - A * v(x), x0, x0 + W, 36),
      ) +
      P('a', d) +
      P('fa', on) +
      (off ? P('fc', off, ' style="opacity:.25"') : '');
  });
  return s;
}
