/** 立体の部品の形を作る。1 つの頂点は、位置 3 と法線 3 の 6 個の数 */
import { add, cross, sub, unit, type V } from './mat';

/** 回転面。輪郭は [半径, 高さ] の並びで、角は同じ点を 2 回書く */
export function lathe(p: [number, number][], n = 48, sz = 1): number[] {
  const o: number[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const [r0, y0] = p[i],
      [r1, y1] = p[i + 1],
      l = Math.hypot(r1 - r0, y1 - y0);
    if (l < 1e-9) continue;
    /* なめらかにつなぐ所は、前後の面の平均の向きにする */
    const nr = (a: number): [number, number] => {
        const q = (j: number): [number, number] | null => {
          if (j < 0 || j + 1 >= p.length) return null;
          const dx = p[j + 1][0] - p[j][0],
            dy = p[j + 1][1] - p[j][1],
            m = Math.hypot(dx, dy);
          return m < 1e-9 ? null : [dy / m, -dx / m];
        };
        const s = q(i) as [number, number],
          t = q(a ? i + 1 : i - 1) ?? s,
          m = Math.hypot(s[0] + t[0], s[1] + t[1]) || 1;
        return s[0] * t[0] + s[1] * t[1] < 0.6 ? s : [(s[0] + t[0]) / m, (s[1] + t[1]) / m];
      },
      n0 = nr(0),
      n1 = nr(1);
    for (let k = 0; k < n; k++) {
      const v = (kk: number, r: number, y: number, q: [number, number]) => {
        const a = (kk / n) * 2 * Math.PI,
          c = Math.cos(a),
          s = Math.sin(a);
        o.push(r * c, y, r * s * sz, q[0] * c, q[1], (q[0] * s) / sz);
      };
      v(k, r0, y0, n0);
      v(k, r1, y1, n1);
      v(k + 1, r1, y1, n1);
      v(k, r0, y0, n0);
      v(k + 1, r1, y1, n1);
      v(k + 1, r0, y0, n0);
    }
  }
  return o;
}
/** 点の列に沿う管 */
export function tube(p: V[], r: number | ((t: number) => number), n = 20): number[] {
  const o: number[] = [],
    rad = typeof r === 'number' ? () => r : r;
  let u: V = [0, 1, 0];
  const fr = p.map((q, i) => {
    const t = unit(sub(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)]));
    const s = unit(cross(t, u));
    u = cross(s, t);
    return { q, s, u, r: rad(i / (p.length - 1)) };
  });
  for (let i = 0; i + 1 < fr.length; i++)
    for (let k = 0; k < n; k++) {
      const v = (f: (typeof fr)[number], kk: number) => {
        const a = (kk / n) * 2 * Math.PI,
          d = add([f.s[0] * Math.cos(a), f.s[1] * Math.cos(a), f.s[2] * Math.cos(a)], f.u, Math.sin(a));
        o.push(...add(f.q, d, f.r), ...d);
      };
      v(fr[i], k);
      v(fr[i + 1], k);
      v(fr[i + 1], k + 1);
      v(fr[i], k);
      v(fr[i + 1], k + 1);
      v(fr[i], k + 1);
    }
  /* 両端を、丸みのあるふたで閉じる */
  for (const [f, g, e] of [
    [fr[0], fr[1], 0],
    [fr[fr.length - 1], fr[fr.length - 2], 1],
  ] as const) {
    const t = unit(sub(f.q, g.q)),
      B = 4,
      v = (j: number, kk: number) => {
        const a = (kk / n) * 2 * Math.PI,
          b = (j / B) * (Math.PI / 2),
          d = add([f.s[0] * Math.cos(a), f.s[1] * Math.cos(a), f.s[2] * Math.cos(a)], f.u, Math.sin(a)),
          m = add([d[0] * Math.cos(b), d[1] * Math.cos(b), d[2] * Math.cos(b)], t, Math.sin(b));
        o.push(...add(add(f.q, d, f.r * Math.cos(b)), t, f.r * 0.6 * Math.sin(b)), ...m);
      };
    for (let j = 0; j < B; j++)
      for (let k = 0; k < n; k++)
        for (const [x, y] of e
          ? [
              [j, k],
              [j + 1, k],
              [j + 1, k + 1],
              [j, k],
              [j + 1, k + 1],
              [j, k + 1],
            ]
          : [
              [j, k],
              [j + 1, k + 1],
              [j + 1, k],
              [j, k],
              [j, k + 1],
              [j + 1, k + 1],
            ])
          v(x, y);
  }
  return o;
}
