/** 機体・発射台・パラシュートの形。1 頂点は 位置 3・法線 3・色 3・材質 1（0 塗装、1 金属、2 布） */
import { CUT, DIA, LEN, RAIL } from './flight';
import { add, cross, mul, norm, sub, type V3 } from './vec';

export class Shape {
  readonly v: number[] = [];
  tri(a: V3, b: V3, c: V3, col: V3, m = 0, na?: V3, nb?: V3, nc?: V3): void {
    const n = norm(cross(sub(b, a), sub(c, a)));
    for (const [p, q] of [
      [a, na ?? n],
      [b, nb ?? n],
      [c, nc ?? n],
    ] as const)
      this.v.push(...p, ...q, ...col, m);
  }
  /** はためく布の 1 枚。p・q が付け根、u・w が先 */
  hem(p: V3, q: V3, u: V3, w: V3, col: V3, n: V3): void {
    for (const [a, m] of [
      [p, 3],
      [q, 3],
      [w, 4],
      [p, 3],
      [w, 4],
      [u, 4],
    ] as const)
      this.v.push(...a, ...n, ...col, m);
  }
  quad(a: V3, b: V3, c: V3, d: V3, col: V3, m = 0): void {
    this.tri(a, b, c, col, m);
    this.tri(a, c, d, col, m);
  }
  box(
    c: V3,
    h: V3,
    col: V3,
    m = 0,
    ax: [V3, V3, V3] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
  ): void {
    const p = (x: number, y: number, z: number): V3 =>
      add(add(add(c, ax[0], x * h[0]), ax[1], y * h[1]), ax[2], z * h[2]);
    this.quad(p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), p(1, -1, 1), col, m);
    this.quad(p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), p(-1, -1, -1), col, m);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), col, m);
    this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), col, m);
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), col, m);
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), col, m);
  }
  /** 2 点を結ぶ丸い棒 */
  rod(a: V3, b: V3, r: number, col: V3, m = 1, n = 6): void {
    const d = norm(sub(b, a)),
      u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
      w = cross(d, u);
    for (let i = 0; i < n; i++) {
      const f = (k: number) => {
          const t = (k / n) * 2 * Math.PI;
          return add(mul(u, Math.cos(t)), w, Math.sin(t));
        },
        p = f(i),
        q = f(i + 1),
        A = add(a, p, r),
        B = add(a, q, r),
        C = add(b, q, r),
        D = add(b, p, r);
      this.tri(A, C, B, col, m, p, q, q);
      this.tri(A, D, C, col, m, p, p, q);
    }
  }
  /** 軸 y のまわりに回した形。prof は [半径, 高さ] の並び */
  turn(
    prof: readonly (readonly [number, number])[],
    col: (y: number, a: number) => V3,
    mat: (y: number) => number,
    n = 40,
  ): void {
    for (let k = 0; k + 1 < prof.length; k++) {
      const [r0, y0] = prof[k],
        [r1, y1] = prof[k + 1],
        s = Math.hypot(r1 - r0, y1 - y0) || 1,
        ny = (r0 - r1) / s,
        nr = (y1 - y0) / s;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI,
          b = ((i + 1) / n) * 2 * Math.PI,
          N = (t: number): V3 => [Math.cos(t) * nr, ny, Math.sin(t) * nr],
          P = (r: number, y: number, t: number): V3 => [r * Math.cos(t), y, r * Math.sin(t)],
          c = col((y0 + y1) / 2, (a + b) / 2),
          m = mat((y0 + y1) / 2);
        this.tri(P(r0, y0, a), P(r1, y1, b), P(r0, y0, b), c, m, N(a), N(b), N(b));
        this.tri(P(r0, y0, a), P(r1, y1, a), P(r1, y1, b), c, m, N(a), N(a), N(b));
      }
    }
  }
}
const R = DIA / 2,
  WHITE: V3 = [0.8, 0.8, 0.78],
  BLACK: V3 = [0.035, 0.036, 0.04],
  RED: V3 = [0.72, 0.1, 0.03],
  STEEL: V3 = [0.5, 0.5, 0.5],
  DARK: V3 = [0.12, 0.12, 0.125];
export const NOSE = LEN - 0.78;
const stripe = (y: number, a: number): V3 => {
  const q = Math.floor((((a / (2 * Math.PI)) * 4) % 4) + 4) % 4;
  /* 自転が分かるように、2 か所を市松に塗る */
  if (y > 2.55 && y < 2.95) return q % 2 ? BLACK : WHITE;
  if (y > 0.62 && y < 0.74) return RED;
  return WHITE;
};
export function body(): Shape {
  const s = new Shape();
  s.turn(
    [
      [0.045, 0.1],
      [0.075, -0.02],
      [0.082, -0.02],
      [0.05, 0.1],
    ],
    () => [0.1, 0.09, 0.085],
    () => 1,
  );
  s.turn(
    [
      [0.05, 0.05],
      [R * 0.93, 0.03],
      [R, 0.06],
    ],
    () => DARK,
    () => 1,
  );
  s.turn(
    /* カメラのすぐそばでは、長い三角形だと前後の判定が狂うので細かく切る */
    [0.06, 0.62, 0.74, 1.2, ...Array.from({ length: 33 }, (_, i) => 1.35 + i * 0.0365), 2.55, 2.95, CUT - 0.012].map(
      (y) => [R, y] as const,
    ),
    stripe,
    () => 0,
  );
  s.turn(
    [
      [R * 0.97, CUT - 0.012],
      [R * 0.97, CUT],
    ],
    () => STEEL,
    () => 1,
  );
  /* 尾翼 4 枚。付け根 0.5 m、張り出し 0.24 m */
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4,
      d: V3 = [Math.cos(a), 0, Math.sin(a)],
      n: V3 = [-Math.sin(a), 0, Math.cos(a)],
      p = (r: number, y: number, t: number): V3 => add(add([0, y, 0], d, r), n, t),
      col = i === 0 ? BLACK : RED;
    const A = [p(R - 0.005, 0.07, 0.006), p(R + 0.24, 0.0, 0.003), p(R + 0.24, 0.17, 0.003), p(R - 0.005, 0.56, 0.006)],
      B = [p(R - 0.005, 0.07, -0.006), p(R + 0.24, 0.0, -0.003), p(R + 0.24, 0.17, -0.003), p(R - 0.005, 0.56, -0.006)];
    s.quad(A[0], A[3], A[2], A[1], col);
    s.quad(B[0], B[1], B[2], B[3], col);
    s.quad(A[1], A[2], B[2], B[1], STEEL, 1);
    s.quad(A[2], A[3], B[3], B[2], STEEL, 1);
    s.quad(A[0], A[1], B[1], B[0], STEEL, 1);
  }
  /* 発射レールの金具と、カメラのふくらみ */
  for (const y of [0.5, 2.4]) s.box([0, y, -(R + 0.012)], [0.012, 0.03, 0.014], STEEL, 1);
  return s;
}
export function nose(): Shape {
  const s = new Shape(),
    L = LEN - NOSE,
    pr: [number, number][] = [
      [R, CUT],
      [R, 3.2],
      [R, 3.42],
      [R, NOSE],
    ];
  /* 先のとがった形（フォン・カルマン） */
  for (let i = 1; i <= 22; i++) {
    const x = 1 - (i / 22) ** 1.3,
      t = Math.acos(1 - 2 * x);
    pr.push([(R * Math.sqrt(Math.max(0, t - Math.sin(2 * t) / 2))) / Math.sqrt(Math.PI), NOSE + L * (1 - x)]);
  }
  s.turn(
    pr,
    (y) => (y < NOSE ? (y > 3.2 && y < 3.42 ? DARK : WHITE) : y > LEN - 0.07 ? STEEL : RED),
    (y) => (y > LEN - 0.07 ? 1 : 0),
  );
  return s;
}
/** 発射台。pt は機体の軸（発射角）に沿う向き、sd は横 */
export function pad(ax: V3, base: V3): { site: Shape; tower: Shape } {
  const t = new Shape(),
    sd = norm(cross(ax, [0, 1, 0])),
    bk = norm(cross(sd, ax)),
    at = (s: number, u: number, w: number): V3 => add(add(add(base, ax, s), bk, u), sd, w),
    L = RAIL + 1.6,
    y0 = R + 0.03,
    w = 0.17,
    col: V3 = [0.62, 0.62, 0.6];
  /* 三角のトラスのレール。機体の背中側（bk の負の向き）に立つ */
  t.box(at(L / 2 - 0.5, -(y0 + 0.012), 0), [0.025, L / 2, 0.02], [0.55, 0.56, 0.58], 1, [sd, ax, bk]);
  const c = [
    [-(y0 + 0.07), 0],
    [-(y0 + 0.42), -w],
    [-(y0 + 0.42), w],
  ];
  for (const [u, v] of c) t.rod(at(-0.5, u, v), at(L - 0.5, u, v), 0.022, col);
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = -0.5 + (i * L) / n,
      b = a + L / n;
    for (let k = 0; k < 3; k++) {
      const p = c[k],
        q = c[(k + 1) % 3];
      t.rod(at(a, p[0], p[1]), at(b, q[0], q[1]), 0.011, col, 1, 4);
      t.rod(at(a, p[0], p[1]), at(a, q[0], q[1]), 0.011, col, 1, 4);
    }
  }
  /* 支える脚 */
  const foot = at(0.2, -(y0 + 0.3), 0);
  t.rod([foot[0], 0, foot[2]], foot, 0.07, [0.35, 0.36, 0.37]);
  for (const s of [-1, 1]) {
    const g = add(add([0, 0.1, 0], bk, -3.1), sd, s * 1.1);
    t.rod([g[0], 0.1, g[2]], at(4.6, -(y0 + 0.42), s * w), 0.045, [0.85, 0.62, 0.06], 0);
    t.rod([g[0], 0.1, g[2]], [foot[0], 0.15, foot[2]], 0.035, [0.85, 0.62, 0.06], 0);
  }
  /* 炎をそらす板 */
  t.quad(
    add([-0.9, 0.04, 0.9], bk, 0.2),
    add([0.9, 0.04, 0.9], bk, 0.2),
    [0.9, 0.55, -0.7],
    [-0.9, 0.55, -0.7],
    [0.2, 0.19, 0.18],
    1,
  );
  const s = new Shape(),
    con: V3 = [0.33, 0.31, 0.28];
  s.box([0, -0.03, 0], [3.7, 0.065, 3.7], con);
  /* 小屋・吹き流し */
  const hut = (x: number, z: number, yaw: number, h: V3, cl: V3) => {
    const a: [V3, V3, V3] = [
      [Math.cos(yaw), 0, Math.sin(yaw)],
      [0, 1, 0],
      [-Math.sin(yaw), 0, Math.cos(yaw)],
    ];
    s.box([x, h[1], z], h, cl, 0, a);
  };
  hut(-118, 96, 0.5, [6.1, 1.3, 1.22], [0.75, 0.75, 0.73]);
  hut(-131, 86, 0.9, [3, 1.25, 1.22], [0.16, 0.3, 0.42]);
  s.rod([-88, 0, 84], [-88, 7, 84], 0.05, [0.8, 0.8, 0.8], 0);
  s.rod([-88, 6.8, 84], [-88 + DOWNX * 2.4, 6.5, 84 - DOWNX * 1.8], 0.28, [0.85, 0.32, 0.03], 2, 8);
  return { site: s, tower: t };
}
const DOWNX = 0.75;
/** 観客のいる所。発射台から 640 m（規則で求める 2,000 ft = 610 m より外） */
const SEAT = 640,
  /** 発射台から見た観客の向き（北東寄り） */
  SIDE: V3 = [0.8185, 0, -0.5747];
/** 地上のカメラ。観客の 62 m 後ろの、少し高い所 */
export const TRIPOD: V3 = [SIDE[0] * (SEAT + 62), 2.7, SIDE[2] * (SEAT + 62)];
/** 観客と車。a は観客の列から発射台の側へ、b は発射台に向かって右へ測る [m] */
export function crowd(): Shape {
  const s = new Shape(),
    f: V3 = [-SIDE[0], 0, -SIDE[2]],
    rt: V3 = [-f[2], 0, f[0]],
    at = (a: number, b: number, y: number): V3 => {
      const q = add(add(mul(SIDE, SEAT), f, a), rt, b);
      return [q[0], y, q[2]];
    };
  let sd = 5;
  const rnd = () => {
      sd = (sd * 16807) % 2147483647;
      return sd / 2147483647;
    },
    TOP: V3[] = [
      [0.62, 0.62, 0.6],
      [0.08, 0.14, 0.3],
      [0.5, 0.08, 0.05],
      [0.12, 0.26, 0.2],
      [0.55, 0.38, 0.1],
      [0.05, 0.05, 0.06],
      [0.25, 0.42, 0.55],
    ],
    LEG: V3[] = [
      [0.05, 0.07, 0.13],
      [0.3, 0.25, 0.17],
      [0.08, 0.08, 0.09],
    ],
    SKIN: V3[] = [
      [0.55, 0.33, 0.22],
      [0.32, 0.18, 0.11],
      [0.6, 0.4, 0.28],
    ],
    HAIR: V3[] = [
      [0.03, 0.025, 0.02],
      [0.14, 0.08, 0.04],
      [0.4, 0.38, 0.35],
    ];
  /* 人。k は 0 立って見る、1 手をかざす、2 電話で撮る、3 指さす */
  const man = (a: number, b: number, k: number) => {
    const h = 0.9 + 0.13 * rnd(),
      tc = TOP[Math.floor(rnd() * TOP.length)],
      lc = LEG[Math.floor(rnd() * 3)],
      sk = SKIN[Math.floor(rnd() * 3)],
      hr = HAIR[Math.floor(rnd() * 3)],
      p = (x: number, y: number, z: number) => at(a + z * h, b + x * h, y * h);
    for (const q of [-1, 1]) {
      s.rod(p(q * 0.1, 0.04, 0.02 * q), p(q * 0.085, 0.86, 0), 0.078 * h, lc, 0, 7);
      s.rod(p(q * 0.1, 0.03, -0.05), p(q * 0.1, 0.03, 0.15), 0.045 * h, [0.06, 0.05, 0.05], 0, 5);
      const el =
          k === 1 && q > 0
            ? p(0.34, 1.42, 0.2)
            : k === 2
              ? p(q * 0.27, 1.2, 0.2)
              : k === 3 && q > 0
                ? p(0.3, 1.5, 0.3)
                : p(q * 0.27, 1.14, 0.0),
        hd =
          k === 1 && q > 0
            ? p(0.1, 1.68, 0.14)
            : k === 2
              ? p(q * 0.06, 1.55, 0.34)
              : k === 3 && q > 0
                ? p(0.36, 1.68, 0.62)
                : p(q * 0.26, 0.86, 0.1);
      s.rod(p(q * 0.2, 1.42, 0), el, 0.05 * h, tc, 0, 6);
      s.rod(el, hd, 0.04 * h, sk, 0, 6);
    }
    s.rod(p(0, 0.82, 0), p(0, 1.12, 0), 0.15 * h, tc, 0, 9);
    s.rod(p(0, 1.1, 0), p(0, 1.44, 0), 0.185 * h, tc, 0, 9);
    s.rod(p(0, 1.44, 0), p(0, 1.56, 0.01), 0.055 * h, sk, 0, 6);
    s.rod(p(0, 1.53, 0.015), p(0, 1.75, 0.015), 0.098 * h, sk, 0, 9);
    s.rod(p(0, 1.6, -0.028), p(0, 1.775, -0.012), 0.104 * h, hr, 0, 9);
    s.quad(p(-0.09, 1.775, -0.1), p(0.09, 1.775, -0.1), p(0.09, 1.775, 0.09), p(-0.09, 1.775, 0.09), hr);
    if (k === 2) s.box(p(0, 1.57, 0.37), [0.075 * h, 0.04 * h, 0.006], [0.02, 0.02, 0.025], 0, [rt, [0, 1, 0], f]);
  };
  for (const [a, b, k] of [
    [0.4, -5.6, 0],
    [-0.5, -4.7, 1],
    [0.8, -3.9, 2],
    [-1.4, -3.1, 0],
    [0.2, -2.3, 3],
    [0.1, -1.6, 0],
    [1.6, 1.7, 2],
    [0.6, 2.5, 1],
    [-0.8, 3.2, 0],
    [0.9, 4.1, 0],
    [0.5, 4.8, 3],
    [-1.8, 5.9, 2],
    [0.3, 7.1, 0],
    [-0.4, 7.8, 1],
    [1.2, 9.6, 0],
    [0.2, -7.9, 0],
    [0.7, -8.6, 2],
  ])
    man(a, b, k);
  /* 車。横から見た輪郭を、幅の向きに伸ばす。yaw は b の向きから */
  type P2 = [number, number];
  const car = (
    a: number,
    b: number,
    yaw: number,
    low: P2[],
    cab: P2[],
    w: number,
    col: V3,
    wh: number[],
    wr: number,
  ) => {
    const c = Math.cos(yaw),
      q = Math.sin(yaw),
      p = (x: number, y: number, z: number) => at(a + x * q + z * c, b + x * c - z * q, y),
      ext = (o: P2[], hw: number, top: number, cl: V3, m: number, lid: V3) => {
        const z = (y: number) => hw - Math.max(0, y - top) * 0.32;
        for (let i = 0; i < o.length; i++) {
          const A = o[i],
            B = o[(i + 1) % o.length];
          s.quad(
            p(A[0], A[1], -z(A[1])),
            p(A[0], A[1], z(A[1])),
            p(B[0], B[1], z(B[1])),
            p(B[0], B[1], -z(B[1])),
            Math.abs(B[1] - A[1]) < 0.12 && A[1] > top ? lid : cl,
            m,
          );
          if (i > 0 && i < o.length - 1)
            for (const e of [-1, 1])
              s.tri(p(o[0][0], o[0][1], e * z(o[0][1])), p(A[0], A[1], e * z(A[1])), p(B[0], B[1], e * z(B[1])), cl, m);
        }
      };
    ext(low, w, 9, col, 0, col);
    ext(cab, w - 0.05, cab[0][1], [0.03, 0.035, 0.04], 0, col);
    for (const x of wh)
      for (const e of [-1, 1]) {
        s.rod(p(x, wr, e * (w - 0.2)), p(x, wr, e * (w + 0.015)), wr, [0.025, 0.025, 0.028], 0, 14);
        /* 車輪の外の面 */
        for (let i = 0; i < 14; i++) {
          const u = (i / 14) * 2 * Math.PI,
            v = ((i + 1) / 14) * 2 * Math.PI,
            g = (t: number, r: number) => p(x + r * Math.cos(t), wr + r * Math.sin(t), e * (w + 0.016));
          s.tri(g(0, 0), g(u, wr), g(v, wr), [0.025, 0.025, 0.028]);
          s.tri(
            p(x, wr, e * (w + 0.02)),
            p(x + wr * 0.6 * Math.cos(u), wr + wr * 0.6 * Math.sin(u), e * (w + 0.02)),
            p(x + wr * 0.6 * Math.cos(v), wr + wr * 0.6 * Math.sin(v), e * (w + 0.02)),
            [0.45, 0.45, 0.46],
            1,
          );
        }
      }
    const x0 = Math.min(...low.map((o) => o[0])),
      x1 = Math.max(...low.map((o) => o[0]));
    for (const e of [-1, 1]) {
      s.box(
        p(x1 - 0.03, 0.72, e * (w - 0.22)),
        [0.06, 0.07, 0.16],
        [0.8, 0.8, 0.78],
        1,
        [p(1, 0, 0), [0, 1, 0], p(0, 0, 1)].map((o, i) => (i === 1 ? o : norm(sub(o as V3, p(0, 0, 0))))) as [
          V3,
          V3,
          V3,
        ],
      );
      s.box(
        p(x0 + 0.03, 0.8, e * (w - 0.16)),
        [0.05, 0.08, 0.12],
        [0.45, 0.02, 0.015],
        0,
        [p(1, 0, 0), [0, 1, 0], p(0, 0, 1)].map((o, i) => (i === 1 ? o : norm(sub(o as V3, p(0, 0, 0))))) as [
          V3,
          V3,
          V3,
        ],
      );
    }
  };
  const sedan: P2[] = [
      [-2.25, 0.3],
      [2.2, 0.3],
      [2.28, 0.62],
      [2.1, 0.8],
      [0.95, 0.94],
      [-1.75, 0.98],
      [-2.25, 0.92],
    ],
    sCab: P2[] = [
      [-1.7, 0.93],
      [1.05, 0.93],
      [0.32, 1.4],
      [-0.95, 1.43],
    ],
    suv: P2[] = [
      [-2.25, 0.38],
      [2.2, 0.38],
      [2.28, 0.75],
      [2.12, 1.0],
      [1.05, 1.1],
      [-2.2, 1.12],
      [-2.3, 0.9],
    ],
    uCab: P2[] = [
      [-2.15, 1.06],
      [1.1, 1.06],
      [0.42, 1.68],
      [-1.95, 1.74],
    ],
    hatch: P2[] = [
      [-1.85, 0.3],
      [1.9, 0.3],
      [1.98, 0.62],
      [1.8, 0.82],
      [0.95, 0.96],
      [-1.85, 1.0],
    ],
    hCab: P2[] = [
      [-1.8, 0.94],
      [1.02, 0.94],
      [0.3, 1.46],
      [-1.45, 1.5],
    ];
  car(17, -5.2, 0.12, sedan, sCab, 0.9, [0.62, 0.63, 0.64], [-1.4, 1.38], 0.32);
  car(16, 5.4, -0.16, suv, uCab, 0.95, [0.07, 0.13, 0.22], [-1.4, 1.42], 0.37);
  car(18, 11.2, 0.2 + Math.PI, hatch, hCab, 0.86, [0.5, 0.07, 0.04], [-1.2, 1.22], 0.31);
  car(20, 17.5, 0.1, suv, uCab, 0.95, [0.68, 0.67, 0.63], [-1.4, 1.42], 0.37);
  car(19, 24.5, -0.1, sedan, sCab, 0.9, [0.1, 0.1, 0.11], [-1.4, 1.38], 0.32);
  /* トラック。運転台と荷台の箱 */
  car(
    19,
    -13.2,
    0.08,
    [
      [-3.6, 0.55],
      [3.3, 0.55],
      [3.4, 0.95],
      [3.3, 1.35],
      [2.0, 1.35],
      [1.8, 0.95],
      [-3.6, 0.95],
    ],
    [
      [1.62, 1.3],
      [3.3, 1.3],
      [2.95, 2.15],
      [1.65, 2.2],
    ],
    1.08,
    [0.72, 0.72, 0.7],
    [-2.3, 2.4],
    0.44,
  );
  {
    const c = Math.cos(0.08),
      q = Math.sin(0.08),
      o = at(19 - 1.05 * q, -13.2 - 1.05 * c, 2.05),
      x: V3 = norm(add(mul(rt, c), f, q)),
      z: V3 = norm(add(mul(rt, -q), f, c));
    s.box(o, [2.55, 1.1, 1.14], [0.76, 0.76, 0.74], 0, [x, [0, 1, 0], z]);
    s.box(add(o, z, -1.15), [2.55, 0.12, 0.01], [0.75, 0.22, 0.03], 0, [x, [0, 1, 0], z]);
  }
  /* 立ち入りを止めるひもと杭 */
  for (let i = -9; i <= 9; i++) {
    s.rod(at(26, i * 4, 0), at(26, i * 4, 1), 0.03, [0.75, 0.3, 0.05], 0, 5);
    if (i < 9) s.rod(at(26, i * 4, 0.9), at(26, i * 4 + 4, 0.9), 0.02, [0.85, 0.75, 0.1], 0, 4);
  }
  /* 三脚のカメラ */
  for (const b of [0.3, 8.7]) {
    for (let i = 0; i < 3; i++)
      s.rod(
        at(1.4 + 0.35 * Math.cos(i * 2.09), b + 0.35 * Math.sin(i * 2.09), 0),
        at(1.4, b, 1.35),
        0.018,
        [0.05, 0.05, 0.05],
        0,
        5,
      );
    s.rod(at(1.15, b, 1.48), at(1.85, b, 1.52), 0.06, [0.6, 0.6, 0.58], 0, 8);
  }
  return s;
}
/** パラシュートの傘。半径 1。原点は吊り点で、傘の縁は高さ h */
export function canopy(gores: number, h: number): Shape {
  const s = new Shape(),
    n = gores * 3,
    pf: [number, number][] = [
      [0.12, 0.62],
      [0.5, 0.55],
      [0.8, 0.38],
      [0.97, 0.15],
      [1, 0],
    ];
  for (let k = 0; k + 1 < pf.length; k++)
    for (let i = 0; i < n; i++) {
      const [r0, y0] = pf[k],
        [r1, y1] = pf[k + 1],
        g = Math.floor(i / 3),
        bl = (j: number) => 1 - 0.045 * (j % 3 ? 0 : 1),
        P = (r: number, y: number, j: number): V3 => {
          const a = (j / n) * 2 * Math.PI;
          return [r * bl(j) * Math.cos(a), h + y, r * bl(j) * Math.sin(a)];
        },
        N = (r: number, y: number, j: number): V3 => {
          const a = (j / n) * 2 * Math.PI;
          return norm([r * Math.cos(a), y * 1.4 + 0.15, r * Math.sin(a)]);
        },
        c: V3 = g % 2 ? [0.82, 0.8, 0.75] : [0.8, 0.2, 0.03];
      s.tri(P(r0, y0, i), P(r1, y1, i + 1), P(r1, y1, i), c, 2, N(r0, y0, i), N(r1, y1, i + 1), N(r1, y1, i));
      s.tri(P(r0, y0, i), P(r0, y0, i + 1), P(r1, y1, i + 1), c, 2, N(r0, y0, i), N(r0, y0, i + 1), N(r1, y1, i + 1));
    }
  /* 縁に下がる布。区切りごとに切れ目があり、風ではためく。材質 3〜4 は、付け根から先までの位置を兼ねる */
  for (let i = 0; i < n; i++) {
    const Q = (j: number, d: number): V3 => {
        const a = (j / n) * 2 * Math.PI,
          r = 0.985 - 0.02 * d;
        return [r * Math.cos(a), h + 0.02 - 0.17 * d, r * Math.sin(a)];
      },
      a = ((i + 0.5) / n) * 2 * Math.PI,
      N: V3 = [Math.cos(a), 0.1, Math.sin(a)],
      c: V3 = Math.floor(i / 3) % 2 ? [0.8, 0.2, 0.03] : [0.82, 0.8, 0.75],
      [p, q, u, w] = [Q(i + 0.06, 0), Q(i + 0.94, 0), Q(i + 0.12, 1), Q(i + 0.88, 1)];
    s.hem(p, q, u, w, c, N);
  }
  for (let g = 0; g < gores; g++) {
    const a = ((g * 3) / n) * 2 * Math.PI;
    s.rod([0, 0, 0], [0.955 * Math.cos(a), h, 0.955 * Math.sin(a)], 0.004, [0.7, 0.7, 0.68], 0, 3);
  }
  return s;
}
/** 長さ 1 の綱（y の向き） */
export function cord(): Shape {
  const s = new Shape();
  s.rod([0, 0, 0], [0, 1, 0], 0.012, [0.75, 0.7, 0.5], 0, 4);
  return s;
}
