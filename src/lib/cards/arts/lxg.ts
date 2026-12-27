/** 踏切: 遮断かんが下りた踏切を列車が通り、抜けると遮断かんが上がる */
import { ease, mod, P, r1 } from '../draw';
export const loop = 8;
type Q = [number, number];
const L = (...p: Q[]): string => `M${p.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}`,
  Z = (...p: Q[]): string => `${L(...p)}Z`;
const dot = (c: string, x: number, y: number, r: number, ex = ''): string =>
  `<circle class="${c}" cx="${r1(x)}" cy="${r1(y)}" r="${r}"${ex}/>`;
/** 黄と黒のしま。両端を黄にし、黒を細くして暗い配色でも黄が残るようにする */
const bar = (p: Q, q: Q, n: number, w: number): string => {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
    u: Q = [(q[0] - p[0]) / l, (q[1] - p[1]) / l],
    v: Q = [-u[1] * w, u[0] * w],
    at = (d: number, s: number): Q => [p[0] + u[0] * d + v[0] * s, p[1] + u[1] * d + v[1] * s];
  let s = '';
  for (let i = 1; i < n; i += 2) {
    const a = ((i + 0.12) / n) * l,
      z = ((i + 0.88) / n) * l;
    s += Z(at(a, 1), at(z, 1), at(z, -1), at(a, -1));
  }
  const all = Z(at(0, 1), at(l, 1), at(l, -1), at(0, -1));
  return P('sn', all) + P('fc', s, ' style="fill:#1d2226;opacity:1"') + P('c t', all);
};
const sign = (x: number, y: number, r: number, w: number): string =>
  bar([x - r, y - r * 0.62], [x + r, y + r * 0.62], 5, w) + bar([x - r, y + r * 0.62], [x + r, y - r * 0.62], 5, w);
/** 交互に光る警報灯の、光っている方。消えていれば -1 */
const blink = (t: number, on: boolean): number => (on ? (Math.floor(mod(t, 1) * 2) ? 1 : 0) : -1);

const K = 4.3,
  pr = (x: number, y: number, z = 0): Q => [
    54 + K * (0.95 * x - 0.4 * y),
    29.5 - K * (0.17 * x + 0.46 * y) - K * 0.9 * z,
  ];
const box = (c: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: number): string => {
  const f = (d: string, k: number): string => P('hd', d) + P(`f${c}`, d, ` style="opacity:${k}"`) + P(c, d);
  return (
    f(Z(pr(x0, y0, z0), pr(x0, y1, z0), pr(x0, y1, z1), pr(x0, y0, z1)), o + 0.2) +
    f(Z(pr(x0, y0, z0), pr(x1, y0, z0), pr(x1, y0, z1), pr(x0, y0, z1)), o) +
    f(Z(pr(x0, y0, z1), pr(x1, y0, z1), pr(x1, y1, z1), pr(x0, y1, z1)), 0.06)
  );
};
/** 線路は 1 本にし、線を減らして警報機と遮断かんを大きく描く */
export const art = (t0: number): string => {
  const t = mod(t0 - 0.62, loop),
    front = -15 - 40 * (t > 4.5 ? t - loop : t),
    up = ease((t - 2.2) / 0.9) - ease((t - 5.8) / 1),
    on = t < 2.1 || t > 5.1,
    Lt = 56,
    W = 62;
  let s = P('fc', Z(pr(-3.3, -20), pr(3.3, -20), pr(3.3, 20), pr(-3.3, 20)), ' style="opacity:.17"');
  for (const x of [-3.3, 3.3]) s += P('c t', L(pr(x, -20), pr(x, -1.9)) + L(pr(x, 1.9), pr(x, 20)));
  for (let x = -60; x < W; x += 3) if (Math.abs(x) > 4) s += P('c g', L(pr(x, -1.7), pr(x, 1.7)));
  for (const y of [-0.95, 0.95]) s += P('c', L(pr(-W, y), pr(W, y)));
  const th = up * 1.45,
    gate = (d: number, r: number): string => {
      const x = -d * 4.7,
        y = d > 0 ? -4.7 : 3.4,
        h = pr(x, y, 1.15),
        R = d > 0 ? 8.6 : 7.4,
        e = pr(x + d * R * Math.cos(th), y, 1.15 + R * Math.sin(th)),
        q = pr(x, y),
        px = x - (d > 0 ? 5 : -1.9),
        pq = pr(px, y - d * 0.5),
        top = pr(px, y - d * 0.5, r > 5 ? 6.6 : 3.7),
        k = blink(t, on),
        m: Q = [pq[0], pq[1] + (top[1] - pq[1]) * 0.56];
      return (
        P('c w', L(q, h)) +
        bar(h, e, 7, 1.5) +
        P('c w', L(pq, top)) +
        sign(top[0], top[1], r, r * 0.19) +
        [-1, 1].map((g, i) => dot(k === i ? 'fr' : 'fs', m[0] + g * r * 0.62, m[1], r * (k === i ? 0.5 : 0.4))).join('')
      );
    };
  s += gate(-1, 5);
  if (front < W && front + Lt > -W) {
    const a = Math.max(-W, front),
      z = Math.min(W, front + Lt);
    s += box('b', a, z, -1.5, 1.5, 0.55, 3.6, 0.3);
    let w = '';
    for (let x = front + 1.3; x < front + Lt - 3; x += 4.4)
      if (x > -W && x < W - 4) w += Z(pr(x, -1.5, 1.9), pr(x + 2.9, -1.5, 1.9), pr(x + 2.9, -1.5, 3), pr(x, -1.5, 3));
    s += P('hd', w) + P('b t', w);
  }
  return s + gate(1, 9.4);
};
