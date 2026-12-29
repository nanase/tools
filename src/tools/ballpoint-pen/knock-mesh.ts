/** ノックの図の部品の形。先端の出口を x = 0、カムの u = 0 を x = CX とする。単位は mm、角度は度 */
import { CLAW, OUT, rib, teeth } from './cam';

/** 三角形の並び。1 頂点につき位置 3 つと法線 3 つ */
export type Mesh = Float32Array<ArrayBuffer>;
type P3 = readonly [number, number, number];
type P2 = readonly [number, number];

export const CX = 106;
/** 先端の部品を、回転子の位置からずらす量。先端が 2.6 mm 出るように決めた */
export const LEAD = 4.6;
/** ばねのワイヤの半径。頂点シェーダが、伸び縮みさせるときに使う */
export const WIRE = 0.28;
/** ばねの始まりの位置 */
export const SPRING = 12.6;
const RAD = Math.PI / 180;

/** 軸 x のまわりに回した形。輪郭は閉じた折れ線 [x, 半径] で、外側を x の増える向きに並べる */
function lathe(pf: readonly P2[], seg = 72): Mesh {
  const v: number[] = [],
    n = pf.length,
    norm = pf.map((p, i): P2 => {
      const q = pf[(i + 1) % n],
        dx = q[0] - p[0],
        dr = q[1] - p[1],
        l = Math.hypot(dx, dr) || 1;
      return [-dr / l, dx / l];
    }),
    /* 折れ方がゆるい所は、隣の面と法線を混ぜて滑らかに見せる */
    soft = (a: P2, b: P2): P2 => (a[0] * b[0] + a[1] * b[1] > 0.7 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a);
  pf.forEach((p, i) => {
    const q = pf[(i + 1) % n];
    if (p[1] < 1e-6 && q[1] < 1e-6) return;
    const na = soft(norm[i], norm[(i + n - 1) % n]),
      nb = soft(norm[i], norm[(i + 1) % n]);
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * 2 * Math.PI,
        b = ((j + 1) / seg) * 2 * Math.PI,
        add = (s: P2, m: P2, t: number): void => {
          v.push(s[0], s[1] * Math.cos(t), s[1] * Math.sin(t), m[0], m[1] * Math.cos(t), m[1] * Math.sin(t));
        };
      add(p, na, a);
      add(q, nb, b);
      add(q, nb, a);
      add(p, na, a);
      add(p, na, b);
      add(q, nb, b);
    }
  });
  return new Float32Array(v);
}

/** 四角形を足す。法線は辺から求める */
function quad(v: number[], A: P3, D: P3, C: P3, B: P3): void {
  const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    cross = (u: P3, w: P3): P3 => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
    u = sub(B, A);
  let n = cross(u, sub(D, A)),
    l = Math.hypot(...n);
  /* 三角形につぶれているときは、残った角で求める */
  if (l < 1e-9) {
    n = cross(u, sub(C, B));
    l = Math.hypot(...n) || 1;
  }
  for (const p of [A, B, C, A, C, D]) v.push(...p, n[0] / l, n[1] / l, n[2] / l);
}

/** 半径 r0〜r1 の筒で、両端の縁 lo・hi が角度で変わる形。角度は y から z への向き */
function crown(
  r0: number,
  r1: number,
  lo: (f: number) => number,
  hi: (f: number) => number,
  a0 = 0,
  a1 = 360,
  N = 360,
): Mesh {
  const v: number[] = [],
    pt = (f: number, r: number, x: number): P3 => [x, r * Math.cos(f * RAD), r * Math.sin(f * RAD)],
    st = (a1 - a0) / N;
  for (let i = 0; i < N; i++) {
    const f = a0 + i * st + 1e-4,
      g = a0 + (i + 1) * st - 1e-4,
      lf = lo(f),
      lg = lo(g),
      hf = hi(f),
      hg = hi(g);
    quad(v, pt(f, r1, lf), pt(f, r1, hf), pt(g, r1, hg), pt(g, r1, lg));
    quad(v, pt(f, r0, hf), pt(f, r0, lf), pt(g, r0, lg), pt(g, r0, hg));
    quad(v, pt(f, r1, hf), pt(f, r0, hf), pt(g, r0, hg), pt(g, r1, hg));
    quad(v, pt(f, r0, lf), pt(f, r1, lf), pt(g, r1, lg), pt(g, r0, lg));
    if (i === N - 1) continue;
    /* 段差の壁 */
    for (const [now, next] of [
      [lg, lo(g + 2e-4)],
      [hg, hi(g + 2e-4)],
    ])
      if (Math.abs(next - now) > 0.05) quad(v, pt(g, r1, now), pt(g, r0, now), pt(g, r0, next), pt(g, r1, next));
  }
  if (a1 - a0 < 360)
    for (const [f, s] of [
      [a0, 1],
      [a1, -1],
    ]) {
      const e = f + s * 0.001,
        A = pt(f, r0, lo(e)),
        B = pt(f, r1, lo(e)),
        C = pt(f, r1, hi(e)),
        D = pt(f, r0, hi(e));
      if (s > 0) quad(v, A, B, C, D);
      else quad(v, A, D, C, B);
    }
  return new Float32Array(v);
}

/** 長さ 1 のばね。伸び縮みは頂点シェーダで付ける */
function helix(r: number, w: number, turns: number): Mesh {
  const v: number[] = [],
    N = turns * 28,
    M = 8,
    add = (i: number, j: number): void => {
      const a = (i / N) * turns * 2 * Math.PI,
        t = (j / M) * 2 * Math.PI,
        y = Math.cos(a),
        z = Math.sin(a),
        n: P3 = [Math.sin(t), Math.cos(t) * y, Math.cos(t) * z];
      v.push(i / N + n[0] * w, r * y + n[1] * w, r * z + n[2] * w, ...n);
    };
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      add(i, j);
      add(i + 1, j);
      add(i + 1, j + 1);
      add(i, j);
      add(i + 1, j + 1);
      add(i, j + 1);
    }
  return new Float32Array(v);
}

function box(v: number[], x0: number, x1: number, y0: number, y1: number, z: number): void {
  const p = (x: number, y: number, s: number): P3 => [x, y, s * z];
  quad(v, p(x0, y1, -1), p(x1, y1, -1), p(x1, y1, 1), p(x0, y1, 1));
  quad(v, p(x0, y0, -1), p(x0, y0, 1), p(x1, y0, 1), p(x1, y0, -1));
  quad(v, p(x0, y0, 1), p(x0, y1, 1), p(x1, y1, 1), p(x1, y0, 1));
  quad(v, p(x0, y0, -1), p(x1, y0, -1), p(x1, y1, -1), p(x0, y1, -1));
  quad(v, p(x0, y0, -1), p(x0, y1, -1), p(x0, y1, 1), p(x0, y0, 1));
  quad(v, p(x1, y0, -1), p(x1, y0, 1), p(x1, y1, 1), p(x1, y1, -1));
}
function clip(): Mesh {
  const v: number[] = [];
  box(v, 84, 121, 7.2, 8.2, 1.7);
  box(v, 115, 121, 5, 7.3, 1.7);
  box(v, 84, 87, 6, 7.3, 1.7);
  return new Float32Array(v);
}

/* 角のある部品の輪郭。数の並びは [x, 半径] */
const pairs = (...a: number[]): P2[] => Array.from({ length: a.length / 2 }, (_, i): P2 => [a[2 * i], a[2 * i + 1]]);

export const buildParts = () => ({
  nose: lathe(pairs(0, 1.35, 0, 1.9, 1, 2.25, 13, 4.5, 17, 4.9, 17, 3.6, 12.5, 3.6, 12.5, 2, 10, 2, 8, 1.35)),
  grip: lathe(pairs(17, 4.55, 17, 5.15, 18, 5.45, 50, 5.6, 51, 5.3, 51, 4.55)),
  body: lathe(
    pairs(17, 3.6, 17, 4.55, 51, 4.55, 51, 5.35, 124, 5.35, 126, 5, 126, 3.05, 116, 3.05, 116, 4, 95, 4, 92, 3.6),
  ),
  guide: crown(
    2.95,
    4,
    (f) => CX + rib(f),
    () => CX + 10,
  ),
  tip: lathe(
    pairs(-0.02, 0, 0.02, 0.13, 0.12, 0.25, 0.25, 0.33, 0.35, 0.36, 3.6, 1.15, 10, 1.15, 10, 1.45, 14, 1.45, 14, 0),
  ),
  /* 替え芯は回転子に突き当たる長さにする */
  tube: lathe(pairs(13, 0, 13, 1.75, 14, 1.75, 14.2, 1.6, 91.7, 1.6, 91.7, 0)),
  ink: lathe(pairs(14.4, 0, 14.4, 1.63, 62, 1.63, 62, 0)),
  grease: lathe(pairs(62, 0, 62, 1.63, 65, 1.63, 65, 0)),
  collar: lathe(pairs(26, 1.5, 26, 2.6, 27.5, 2.6, 28.5, 1.7, 28.5, 1.5)),
  spring: helix(2.35, WIRE, 9),
  rotor: lathe(pairs(-19, 0, -19, 2.2, -10, 2.2, -9.6, 2.65, -3.4, 2.65, -3.4, 2.1, 1.2, 2.1, 2.4, 1.2, 7, 1.2, 7, 0)),
  claw0: claw(0),
  claw1: claw(1),
  claw2: claw(2),
  crown: crown(1.55, 3.4, teeth, () => 8.4),
  knob: lathe(pairs(8.3, 1.5, 8.3, 2.95, 33, 2.95, 34.2, 2.5, 34.6, 1.6, 34.6, 0, 31, 0, 31, 1.5)),
  clip: clip(),
});
function claw(k: number): Mesh {
  return crown(
    2.05,
    3.75,
    () => -3.4,
    (f) => ((f - k * 120) / 60) * OUT,
    k * 120 - CLAW,
    k * 120,
    8,
  );
}
export type PartKey = keyof ReturnType<typeof buildParts>;
