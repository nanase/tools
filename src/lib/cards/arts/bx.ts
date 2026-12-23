/** ボックス＝ミュラー法: 床の上の山と、奥の 2 枚の壁に映る x と y の分布。山の底が円・ひし形・正方形と替わる */
import { ease, mod, P, pl, TAU } from '../draw';

type XY = [number, number];
type At = (x: number, y: number, z?: number) => XY;

/** 指数 p を q = p / (p + 2) で表した、円・ひし形・円・正方形の順の形。1 つにつき 2 秒で、前半は止まる */
const SHAPES = [1 / 2, 1 / 3, 1 / 2, 0.9],
  EACH = 2;
export const loop = SHAPES.length * EACH;
const shapeAt = (t: number): number => {
  const u = mod(t, loop) / EACH,
    i = Math.floor(u),
    e = ease((u - i - 0.35) / 0.65),
    a = SHAPES[i];
  return a + (SHAPES[(i + 1) % SHAPES.length] - a) * e;
};

/** 床の広さと、見る向き。ページの山と同じ向きから見る */
const L = 3,
  CA = Math.cos(0.62),
  SA = Math.sin(0.62);
const at: At = (x, y, z = 0) => [58.5 + (x * CA - y * SA) * 13.2, 32 - (x * SA + y * CA) * 3.3 - z];

/** 高さの割合が z の切り口の、角度 a の方向の点。曲線 |x|ᵖ + |y|ᵖ = 1 を広げたもの */
function rim(p: number, z: number, a: number): XY {
  const c = Math.cos(a),
    s = Math.sin(a),
    r = ((Math.abs(c) ** p + Math.abs(s) ** p) / (-p * Math.log(z))) ** (-1 / p);
  return [c * r, s * r];
}
/** x の分布 exp(−|x|ᵖ / p) を、面積が 1 になるようにしたときの頂上の高さ */
function crest(p: number): number {
  let s = 0;
  for (let i = 0; i < 80; i++) s += Math.exp(-(((i + 0.5) * 0.1) ** p) / p) * 0.2;
  return 1 / s;
}

const FOOT = 0.1,
  TOP = 0.988;
/** 斜め上から見た山の輪郭・手前の等高線・上の面。H は山の高さ */
function mound(p: number, H: number): { body: string; rings: string[]; cap: string } {
  const spot = (z: number, a: number): XY => at(...rim(p, z, a), ((z - FOOT) / (1 - FOOT)) * H);
  /** 高さ z の切り口の、左の端から手前を通って右の端までの点 */
  const front = (z: number, m: number): XY[] => {
    const ps = Array.from({ length: m }, (_, i) => spot(z, (i / m) * TAU));
    let l = 0,
      r = 0;
    ps.forEach(([x, y], i) => {
      if (x < ps[l][0] - 0.01 || (x < ps[l][0] + 0.01 && y > ps[l][1])) l = i;
      if (x > ps[r][0] + 0.01 || (x > ps[r][0] - 0.01 && y > ps[r][1])) r = i;
    });
    const way = (d: number): XY[] => {
        const out = [ps[l]];
        for (let i = l; i !== r; ) {
          i = mod(i + d, m);
          out.push(ps[i]);
        }
        return out;
      },
      low = (o: XY[]): number => o.reduce((s, q) => s + q[1], 0) / o.length,
      [f, b] = [way(1), way(-1)];
    return low(f) > low(b) ? f : b;
  };
  const ends = [0.15, 0.22, 0.32, 0.44, 0.57, 0.7, 0.82, 0.92, TOP].map((z) => front(z, 48)),
    left = ends.map((f) => f[0]),
    right = ends.map((f) => f[f.length - 1]),
    cap = Array.from({ length: 20 }, (_, i) => spot(TOP, ((i + (p > 4 ? 0.5 : 0)) / 20) * TAU)),
    /* 輪郭の上は、上の面の奥の縁を通す */
    mid = (left[8][1] + right[8][1]) / 2,
    back = cap.filter(([, y]) => y <= mid).sort((a, b) => a[0] - b[0]);
  return {
    body: `${pl([...left, ...back, ...right.reverse(), ...front(FOOT, 32).reverse()])}Z`,
    rings: [0.25, 0.4, 0.6, 0.8].map((z) => pl(front(z, 24))),
    cap: `${pl(cap)}Z`,
  };
}

export function art(t: number): string {
  const q = shapeAt(t),
    p = (2 * q) / (1 - q),
    /* 平らな山は壁の分布を隠すので低くし、壁も同じ割合で下げる */
    low = q > 0.5 ? 1 - 0.8 * (q - 0.5) : 1,
    high = 41 * low * crest(p);
  const wall = (f: (v: number, z: number) => XY): string => {
    const line = Array.from({ length: 45 }, (_, i) => {
      const v = (i / 22 - 1) * L;
      return f(v, high * Math.exp(-(Math.abs(v) ** p) / p));
    });
    return P('fb', `${pl([...line, f(L, 0), f(-L, 0)])}Z`, ' opacity="0.18"') + P('b', pl(line));
  };
  const m = mound(p, 26 * low);
  return (
    P('c g', `${pl([at(-L, -L), at(L, -L), at(L, L), at(-L, L)])}Z`) +
    wall((v, z) => at(v, L, z)) +
    wall((v, z) => at(L, v, z)) +
    P('hd', m.body) +
    P('fa', m.body, ' opacity="0.3"') +
    m.rings.map((r) => P('a t', r)).join('') +
    P('a', m.body) +
    P('a t', m.cap)
  );
}
