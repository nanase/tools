import { clamp } from '../../num/clamp';
import { mod, P, pl, r1 } from '../draw';

/** 折れ線を先頭から割合 r だけ描く */
function partial(pts: [number, number][], r: number): string {
  const out: [number, number][] = [pts[0]];
  let rest = 0;
  for (let i = 1; i < pts.length; i++) rest += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  rest *= clamp(r, 0, 1);
  for (let i = 1; i < pts.length && rest > 0; i++) {
    const [x0, y0] = pts[i - 1],
      [x1, y1] = pts[i],
      l = Math.hypot(x1 - x0, y1 - y0);
    out.push(rest >= l ? pts[i] : [x0 + ((x1 - x0) * rest) / l, y0 + ((y1 - y0) * rest) / l]);
    rest -= l;
  }
  return out.length > 1 ? pl(out) : '';
}

export const loop = 3;

/* JPEG: ジグザグに走査し、係数の棒が順に立つ */
export function art(t: number): string {
  const Z: [number, number][] = [
    [9, 9],
    [19, 9],
    [9, 19],
    [9, 29],
    [29, 9],
    [39, 9],
    [9, 39],
    [19, 39],
    [39, 19],
    [39, 29],
    [29, 39],
    [39, 39],
  ];
  const r = t ? mod(t, 3) / 2 : 1;
  let bars = '';
  [6, 18, 27, 33, 37, 40, 41.5, 42.5].forEach((h, i) => {
    const s = clamp(r * 9 - i, 0, 1);
    if (s > 0) bars += `M${56 + 8 * i} 44V${r1(44 - (44 - h) * s)}`;
  });
  return (
    P('c', 'M4 4H44V44H4Z') +
    (t ? P('c g', pl(Z)) : '') +
    P('a', partial(Z, r * 1.15)) +
    P('c d', 'M52 44H116') +
    (bars ? P('b', bars) : '')
  );
}
