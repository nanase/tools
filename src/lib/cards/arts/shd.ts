/** シャドウマップ: 視点が太陽の位置まで動くと、箱と球の影が物の後ろに隠れて見えなくなる */
import { type Art, ease, P, pl, r1 } from '../draw';

export const loop = 8;
type V = readonly [number, number, number];
type Q = [number, number];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** 太陽の向き、箱の 2 つの角、球の中心と半径、横から見る向き、太陽を描く箱の角からの距離 */
const SUN = norm([-0.72, 0.6, -0.16]);
const [X0, Y0, Z0, X1, Y1, Z1] = [-1.15, 0, -0.95, -0.05, 1.1, 0.15];
const BALL: V = [1.62, 0.5, 0.75];
const R = 0.5;
const SIDE: V = [0.22, 0.5, 1];
const D = 1.05;
/** 注視点 */
const AT: V = [0.7, 0.35, 0];

/* ---------- 平行に見る視点 ---------- */
interface Eye {
  d: V;
  r: V;
  u: V;
  f: (p: V) => Q;
  k: number;
}
function eye(d0: V, cx: number, cy: number, k: number): Eye {
  const d = norm(d0);
  const r = norm(cross([0, 1, 0], d));
  const u = cross(d, r);
  const f = (p: V): Q => {
    const q: V = [p[0] - AT[0], p[1] - AT[1], p[2] - AT[2]];
    return [cx + dot(q, r) * k, cy - dot(q, u) * k];
  };
  return { d, r, u, k, f };
}
const between = (a: V, b: V, s: number): V => [
  a[0] + (b[0] - a[0]) * s,
  a[1] + (b[1] - a[1]) * s,
  a[2] + (b[2] - a[2]) * s,
];

/* ---------- 影 ---------- */
/** 光に沿って床へ落とす */
const drop = (p: V): V => [p[0] - (SUN[0] / SUN[1]) * p[1], 0, p[2] - (SUN[2] / SUN[1]) * p[1]];
const CORNERS = Array.from({ length: 8 }, (_, i): V => [i & 1 ? X1 : X0, i & 2 ? Y1 : Y0, i & 4 ? Z1 : Z0]);
/** 点の並びを囲む凸の輪郭 */
function hull(ps: Q[]): Q[] {
  const s = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: Q[]): Q[] => {
    const o: Q[] = [];
    for (const p of q) {
      while (o.length > 1) {
        const [a, b] = [o[o.length - 2], o[o.length - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        o.pop();
      }
      o.push(p);
    }
    return o.slice(0, -1);
  };
  return [...half(s), ...half(s.reverse())];
}
const closed = (p: Q[]): string => `${pl(p)}Z`;
const LIGHT = eye(SUN, 0, 0, 1);
/** 球の、光に垂直な周の点 */
const RIM = Array.from({ length: 28 }, (_, i): V => {
  const a = (i * 2 * Math.PI) / 28;
  const [c, s] = [R * Math.cos(a), R * Math.sin(a)];
  const at = (j: 0 | 1 | 2): number => BALL[j] + c * LIGHT.r[j] + s * LIGHT.u[j];
  return [at(0), at(1), at(2)];
});
const shadows = (e: Eye): string =>
  closed(hull(CORNERS.map((p) => e.f(drop(p))))) + closed(RIM.map((p) => e.f(drop(p))));

/* ---------- 物と床 ---------- */
const FACES: [number[], V][] = [
  [
    [2, 3, 7, 6],
    [0, 1, 0],
  ],
  [
    [0, 2, 6, 4],
    [-1, 0, 0],
  ],
  [
    [1, 3, 7, 5],
    [1, 0, 0],
  ],
  [
    [4, 5, 7, 6],
    [0, 0, 1],
  ],
  [
    [0, 1, 3, 2],
    [0, 0, -1],
  ],
];
const box = (e: Eye): string =>
  FACES.filter(([, n]) => dot(n, e.d) > 0.001)
    .map(([q]) => P('fs', closed(q.map((i) => e.f(CORNERS[i])))))
    .join('');
/** 球。地の色で抜いてから、線と薄い塗りを重ねる */
function orb(e: Eye): string {
  const [x, y] = e.f(BALL);
  const c = `cx="${r1(x)}" cy="${r1(y)}" r="${r1(R * e.k)}"`;
  return `<circle class="hd" ${c}/><circle class="fb" ${c} style="opacity:.3"/><circle class="b" ${c}/>`;
}
function floor(e: Eye): string {
  const [x0, x1, z0, z1] = [-1.9, 3.35, -1.6, 1.55];
  let s = '';
  for (let i = 0; i <= 5; i++) {
    const x = x0 + ((x1 - x0) * i) / 5;
    s += pl([e.f([x, 0, z0]), e.f([x, 0, z1])]);
  }
  for (let i = 0; i <= 3; i++) {
    const z = z0 + ((z1 - z0) * i) / 3;
    s += pl([e.f([x0, 0, z]), e.f([x1, 0, z])]);
  }
  return s;
}

export const art: Art = (t) => {
  const k = t % loop;
  const s = ease((k - 1) / 2.4) - ease((k - 5) / 2.4);
  const e = eye(norm(between(norm(SIDE), SUN, s)), 70 - 10 * s, 31 - 7 * s, 13.8 - 3 * s);
  /* 太陽は箱から見て光の来る向きにある。視点が近づくと広がり、最後は太陽の中から見る形になる */
  const [bx, by] = e.f([X0 + SUN[0] * D, Y1 + SUN[1] * D, Z1 + SUN[2] * D]);
  const g = ease(s * 1.15 - 0.15);
  const [x, y, r] = [bx + (60 - bx) * g, by + (24 - by) * g, 3.4 + 16.4 * g];
  const rays = Array.from({ length: 16 }, (_, i) => {
    if (i % 2 && g < 0.05) return '';
    const a = (i * Math.PI) / 8;
    const end = r + 1.8 + (i % 2 ? 1.8 * g : 2);
    return pl([r + 1.8, end].map((q): Q => [x + q * Math.cos(a), y + q * Math.sin(a)]));
  });
  const mid: V = [(X0 + X1) / 2, (Y0 + Y1) / 2, (Z0 + Z1) / 2];
  const far = dot(BALL, e.d) < dot(mid, e.d);
  return (
    P('c t g', floor(e)) +
    P('fc', shadows(e), ' style="opacity:.42"') +
    (far ? orb(e) + box(e) : box(e) + orb(e)) +
    `<circle class="a" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/>` +
    P('a t', rays.join(''))
  );
};
