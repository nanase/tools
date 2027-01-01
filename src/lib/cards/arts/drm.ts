import { mod, P } from '../draw';

/* 奏者の位置から見下ろしたドラムセット。両手のスティックで叩き、鳴った面が光る */
export const loop = 2;
/** x は奏者の右、y は上、z は客席の向き [cm] */
type V = [x: number, y: number, z: number];
type Pt = [x: number, y: number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (a: V): V => {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
  };

/* 視点 */
const EYE: V = [4, 152, -112],
  F = unit(sub([4, 66, 6], EYE)),
  S = unit(cross([0, 1, 0], F)),
  U = cross(F, S);
const see = (v: V): Pt => {
  const d = sub(v, EYE),
    w = 59 / Math.max(4, dot(d, F));
  return [60 + dot(d, S) * w, 25.6 - dot(d, U) * w];
};
const r2 = (v: number): number => Math.round(v * 100) / 100;
const path = (p: Pt[], close = true): string =>
  `M${p.map(([x, y]) => `${r2(x)} ${r2(y)}`).join('L')}${close ? 'Z' : ''}`;
const op = (v: number): string => ` style="opacity:${v.toFixed(2)}"`;
const ring = (o: V, n: V, r: number, N: number): V[] => {
  const a = unit(cross(Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], n)),
    b = cross(n, a);
  return Array.from({ length: N }, (_, i) => {
    const t = (2 * Math.PI * i) / N,
      x = r * Math.cos(t),
      y = r * Math.sin(t);
    return [o[0] + a[0] * x + b[0] * y, o[1] + a[1] * x + b[1] * y, o[2] + a[2] * x + b[2] * y];
  });
};
/** 点を囲む凸な輪郭 */
function hull(p: Pt[]): Pt[] {
  const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: Pt[]): Pt[] => {
    const o: Pt[] = [];
    for (const v of q) {
      while (o.length > 1) {
        const [a, b] = o.slice(-2);
        if ((b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]) > 0) break;
        o.pop();
      }
      o.push(v);
    }
    o.pop();
    return o;
  };
  return [...half(s), ...half(s.reverse())];
}
/** 太鼓。o は叩く面の中心、n0 はその向き、r は半径、d は胴の長さ、hit は叩いた直後ほど大きい 0〜1 */
function drum(o: V, n0: V, r: number, d: number, hit: number, head = 0.62): string {
  const n = unit(n0),
    A = ring(o, n, r, 26).map(see),
    B = ring([o[0] - n[0] * d, o[1] - n[1] * d, o[2] - n[2] * d], n, r, 26).map(see),
    body = path(hull([...A, ...B])),
    cap = path(dot(sub(EYE, o), n) > 0 ? A : B);
  return [
    P('hd', body),
    P('fb', body, op(0.45)),
    P('c', body),
    P('hd', cap),
    P('fc', cap, op(head * (1 - hit * 0.6))),
    hit > 0.02 ? P('fa', cap, op(hit)) : '',
    P('c', cap),
  ].join('');
}
/** シンバル。tip は揺れの傾き、cup は中央の盛り上がりを描くか */
function plate(o: V, n0: V, r: number, hit: number, tip = 0, cup = true): string {
  const n = unit([n0[0] + tip, n0[1], n0[2]]),
    A = path(ring(o, n, r, 30).map(see)),
    h = r * 0.13,
    top: V = [o[0] + n[0] * h, o[1] + n[1] * h, o[2] + n[2] * h],
    C = path(hull([...ring(o, n, r * 0.24, 14), ...ring(top, n, r * 0.12, 14)].map(see)));
  return P('hd', A) + P('fa', A, op(0.5 + 0.5 * hit)) + P('a', A) + (cup ? P('fa', C, op(1)) + P('a t', C) : '');
}
/** 三脚の付いたスタンド */
const stand = (x: number, z: number, top: V): string => {
  const line = (c: string, ...p: V[]): string => P(c, path(p.map(see), false));
  const leg = (i: number): string => {
    const a = 0.5 + (i * 2 * Math.PI) / 3;
    return line('c t', [x, 20, z], [x + 20 * Math.cos(a), 0, z + 20 * Math.sin(a)]);
  };
  return line('c', [x, 14, z], [x, top[1] * 0.6, z], top) + [0, 1, 2].map(leg).join('');
};

/* 叩く時刻 [s] と、叩いてからの時間で消える明るさ・揺れ */
const HAT_AT = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75],
  SNARE_AT = [0.5, 1.5],
  KICK_AT = [0, 1, 1.25],
  CRASH_AT = [0];
const since = (t: number, at: number[]): number => Math.min(...at.map((a) => mod(t - a, loop)));
const glow = (t: number, at: number[], tau = 0.13): number => Math.exp(-since(t, at) / tau);
const swing = (t: number): number => {
  const s = since(t, CRASH_AT);
  return 0.16 * Math.exp(-s * 2.4) * Math.sin(s * 15);
};
interface Hand {
  tip: V;
  up: number;
}
/** 手の動き。次に叩く面の上へ移り、振り下ろす。up は持ち上げた量 [cm] */
function hand(t: number, plan: [at: number, to: V][]): Hand {
  const m = mod(t, loop);
  let i = 0;
  for (let k = 0; k < plan.length; k++) if (plan[k][0] <= m + 1e-6) i = k;
  const [a, p] = plan[i],
    [b0, q] = plan[(i + 1) % plan.length],
    b = b0 <= a ? b0 + loop : b0,
    u = Math.min(1, Math.max(0, (m - a) / (b - a))),
    e = u * u * (3 - 2 * u),
    up = Math.sin(Math.PI * u ** 1.5) * Math.min(26, 60 * (b - a));
  return { tip: [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e + up, p[2] + (q[2] - p[2]) * e], up };
}
function stick({ tip, up }: Hand, side: number): string {
  const a = see(tip),
    b: Pt = [a[0] + side * 15, a[1] + 21 + up * 0.2],
    l = Math.hypot(b[0] - a[0], b[1] - a[1]),
    nx = (b[1] - a[1]) / l,
    ny = -(b[0] - a[0]) / l,
    at = (p: Pt, w: number): Pt => [p[0] + nx * w, p[1] + ny * w],
    q = path([at(a, 0.7), at(b, 1.35), at(b, -1.35), at(a, -0.7)]),
    dot = `<circle class="fc" cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="1.2"${op(1)}/>`;
  return P('hl', q) + P('hd', q) + P('fc', q, op(1)) + dot;
}

const CR: V = [-62, 106, 40],
  HT: V = [-76, 84, -4],
  SN: V = [-19, 66, -38],
  RD: V = [72, 100, 20];
const RIGHT: [number, V][] = [[0, [-48, 108, 26]], ...HAT_AT.map((t): [number, V] => [t, [-63, 87, -10]])],
  LEFT = SNARE_AT.map((t): [number, V] => [t, [-17, 67, -40]]);
export const art = (t0: number): string => {
  /* 止まっているときは、スネアとハイハットを叩いた瞬間を見せる */
  const t = t0 + 0.5,
    hat = glow(t, HAT_AT);
  return [
    stand(-66, 40, CR),
    stand(74, 30, RD),
    stand(HT[0], HT[2], HT),
    drum([6, 30, 8], [0, 0, -1], 28, 42, glow(t, KICK_AT), 0.3),
    drum([-14, 88, 18], [0.12, 0.86, -0.5], 17, 21, 0),
    drum([26, 88, 18], [-0.12, 0.86, -0.5], 18.5, 23, 0),
    drum([58, 64, -24], [-0.06, 1, -0.08], 22, 40, 0),
    drum(SN, [0, 1, -0.05], 19, 14, glow(t, SNARE_AT)),
    plate(CR, [0.24, 1, -0.3], 25, glow(t, CRASH_AT, 0.3), swing(t)),
    plate(RD, [-0.24, 1, -0.3], 29, 0),
    plate([HT[0], HT[1] - 3, HT[2]], [0, 1, 0], 19, hat, 0, false),
    plate(HT, [0, 1, 0], 19, hat),
    stick(hand(t, LEFT), -0.75),
    stick(hand(t, RIGHT), 1.15),
  ].join('');
};
