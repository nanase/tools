/**
 * ヴァイオリンの立体（距離関数）と、光の計算。図の下絵を作るスクリプト（bake.ts）だけが使い、ページでは読み込まない。
 * 座標は figure.ts の演奏者の目線の図と同じ [mm]: x は E 線の側が正、y は表板から上、z は駒 0 から上駒 328 へ
 */
import {
  BRIDGE,
  BRIDGE_M,
  CHIN_CLAMPS,
  CHINREST,
  crPts,
  FHOLE,
  HEART,
  OUTLINE,
  PEG,
  PEGBOX,
  PEGS,
  type Pts,
} from '@lib/cards/shared/violin-shapes';
import { mulberry32 } from '@lib/num/rng';

const { abs, max, min, sqrt, hypot, exp, sin, cos, floor } = Math;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1); /* a > b なら下り */
  return t * t * (3 - 2 * t);
};

/* ---------- 2 次元の形: 輪郭までの符号つき距離（内側が負）を格子に入れて引く ---------- */
interface Grid {
  x0: number;
  y0: number;
  h: number;
  nx: number;
  ny: number;
  d: Float32Array;
}
function polyDist(loops: Pts[], x: number, y: number): number {
  let d = 1e9,
    inside = false;
  for (const p of loops)
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, ay] = p[j],
        [bx, by] = p[i],
        ex = bx - ax,
        ey = by - ay,
        l = ex * ex + ey * ey,
        t = l > 0 ? clamp(((x - ax) * ex + (y - ay) * ey) / l, 0, 1) : 0,
        q = (x - ax - ex * t) ** 2 + (y - ay - ey * t) ** 2;
      if (q < d) d = q;
      if (ay > y !== by > y && x < ax + ((y - ay) * ex) / ey) inside = !inside;
    }
  return inside ? -sqrt(d) : sqrt(d);
}
function grid(loops: Pts[], h: number, pad: number): Grid {
  const xs = loops.flat().map((q) => q[0]),
    ys = loops.flat().map((q) => q[1]),
    x0 = min(...xs) - pad,
    y0 = min(...ys) - pad,
    nx = Math.ceil((max(...xs) + pad - x0) / h) + 1,
    ny = Math.ceil((max(...ys) + pad - y0) / h) + 1,
    d = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) d[j * nx + i] = polyDist(loops, x0 + i * h, y0 + j * h);
  return { x0, y0, h, nx, ny, d };
}
function at(g: Grid, x: number, y: number): number {
  const fx = (x - g.x0) / g.h,
    fy = (y - g.y0) / g.h,
    cx = clamp(fx, 0, g.nx - 1.001),
    cy = clamp(fy, 0, g.ny - 1.001),
    i = floor(cx),
    j = floor(cy),
    u = cx - i,
    w = cy - j,
    k = j * g.nx + i,
    v = (g.d[k] * (1 - u) + g.d[k + 1] * u) * (1 - w) + (g.d[k + g.nx] * (1 - u) + g.d[k + g.nx + 1] * u) * w;
  return fx === cx && fy === cy ? v : v + hypot(fx - cx, fy - cy) * g.h;
}
const mirror = (p: Pts): Pts =>
  p.concat(
    p
      .slice(1, -1)
      .reverse()
      .map(([a, b]) => [a, -b]),
  );
/* 輪郭は (z, x) の並びで持つ */
const gBody = grid([mirror(crPts(OUTLINE, 5)).map(([m, w]) => [BRIDGE_M - m, w])], 1, 6),
  gF = grid([FHOLE.map(([m, w]) => [BRIDGE_M - m, w])], 0.4, 4),
  gChin = grid([crPts([...CHINREST, CHINREST[0]], 3).map(([m, w]) => [BRIDGE_M - m, -w])], 0.8, 5),
  gBridge = grid([BRIDGE, HEART], 0.2, 2),
  gPeg = grid([PEG], 0.3, 2);

/** 格子の値を隣と均す（尖った稜線を消す） */
function blur(g: Grid, src: Float32Array, times: number): Float32Array {
  let a = src;
  for (let it = 0; it < times; it++) {
    const b = new Float32Array(a.length);
    for (let j = 0; j < g.ny; j++)
      for (let i = 0; i < g.nx; i++) {
        const k = j * g.nx + i,
          l = i > 0 ? k - 1 : k,
          r = i < g.nx - 1 ? k + 1 : k,
          u = j > 0 ? k - g.nx : k,
          d = j < g.ny - 1 ? k + g.nx : k;
        b[k] = 0.2 * (a[k] + a[l] + a[r] + a[u] + a[d]);
      }
    a = b;
  }
  return a;
}
/** あご当ての皿のくぼみ [mm] */
const gDish: Grid = {
  ...gChin,
  d: blur(
    gChin,
    gChin.d.map((d) => 6 * smooth(3, 19, -d)),
    30,
  ),
};

/* ---------- 表板の高さ: 縁は少し高く、すぐ内側が溝、中央へ 15 mm ふくらむ ---------- */
const gArch: Grid = (() => {
  const n = gBody.nx * gBody.ny,
    rise = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const t = clamp((-gBody.d[k] - 6) / 50, 0, 1);
    rise[k] = 16 * (1 - (1 - t) ** 2) * smooth(0, 0.18, t) - 1;
  }
  const a = blur(gBody, rise, 14);
  for (let k = 0; k < n; k++) a[k] += 1.6 * (1 - smooth(1, 5.5, -gBody.d[k]));
  return { ...gBody, d: a };
})();
const archAt = (x: number, z: number) => at(gArch, z, x);

/* ---------- 部品 ---------- */
const ZN = 328,
  ZF = 58;
const boardW = (z: number) => 21 - (9 * (z - ZF)) / (ZN - ZF);
const boardY = (x: number, z: number) => 38.5 - (12.5 * (z - ZF)) / (ZN - ZF) - (42 - sqrt(max(0, 42 * 42 - x * x)));
const box = (x: number, y: number, z: number, r: number) => {
  const a = max(x, 0),
    b = max(y, 0),
    c = max(z, 0);
  return sqrt(a * a + b * b + c * c) + min(max(x, y, z), 0) - r;
};
const capsule = (p: number[], a: number[], b: number[], r: number) => {
  const ex = b[0] - a[0],
    ey = b[1] - a[1],
    ez = b[2] - a[2],
    t = clamp(((p[0] - a[0]) * ex + (p[1] - a[1]) * ey + (p[2] - a[2]) * ez) / (ex * ex + ey * ey + ez * ez), 0, 1);
  return hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t, p[2] - a[2] - ez * t) - r;
};
/** 渦巻き: 横から見た（z, y）の渦に沿う点。幅は中心（目）に近いほど広い */
const SPIRAL = (() => {
  const out: { z: number; y: number; r: number; w: number }[] = [],
    C = [ZN + PEGBOX.len + 22, 1];
  for (let i = 0; i <= 200; i++) {
    const t = i / 200,
      th = -Math.PI * 0.7 + t * Math.PI * 4.5,
      R = 20.5 * exp(-0.118 * t * Math.PI * 4.5),
      rho = 0.235 * R + 0.35,
      turn = (t * 4.5) / 2,
      w = turn < 0.45 ? 9.4 - 2.6 * smooth(0, 0.4, turn) : 6.8 + 12.4 * clamp((turn - 0.45) / 1.55, 0, 1) ** 0.85;
    out.push({ z: C[0] + (R - rho) * cos(th), y: C[1] + (R - rho) * sin(th), r: rho, w });
  }
  return out;
})();
const wall = (z: number) => PEGBOX.w0 + ((PEGBOX.w1 - PEGBOX.w0) * (z - ZN)) / PEGBOX.len;
const tailW = (z: number) => 20 - (9 * (-47 - z)) / 99;
const tailTop = (x: number, z: number) => 30 - (9 * (-47 - z)) / 99 - (x * x) / 42;

export type Mat = 'belly' | 'maple' | 'ebony' | 'bridge' | 'bone' | 'steel' | 'cord' | 'resin' | 'rubber' | 'foam';
interface Part {
  mat: Mat;
  /** 弓の影より上に出る部品か（指板・駒・上駒） */
  above: boolean;
  /** 範囲 [x0, x1, y0, y1, z0, z1] */
  b: number[];
  f: (x: number, y: number, z: number) => number;
}

/*
 * 肩当て: 裏板の下を渡る曲がった台とパッド、両端の二股の脚、裏板の縁をはさむゴムの爪 4 つ。
 * 形は次の資料の図から読んだ。寸法の書かれた資料はなく、胴の幅 206 mm を物差しにした。
 * - 取り付けの位置と脚の向き: US 7,385,124 の図 5（胴の輪郭に重ねた平面図）
 * - 台の曲がり方と、裏板に近い側の端が広いこと: US 9,502,016 の図 1・2
 * - 裏板からの高さ: US 5,567,893 の図 1
 * 広い端は G 線の側に付ける。そちらの爪は、胴のいちばん幅の広い所をまたぎ、あご当ての留め金を避ける
 */
const REST_Y = -37.6;
/** 輪郭の、駒の側から測った位置 m の点 [x, z] と外向きの法線（E 線の側） */
const rimAt = (m0: number) => {
  const o = crPts(OUTLINE, 20);
  let k = o.length - 2;
  while (k > 1 && o[k][0] > m0) k--;
  const dm = o[k + 1][0] - o[k - 1][0],
    dw = o[k + 1][1] - o[k - 1][1],
    l = hypot(dm, dw);
  return { x: o[k][1], z: BRIDGE_M - o[k][0], nx: dm / l, nz: dw / l };
};
/** 二股の脚: 側（E 線の側が 1）・爪 2 つの位置・脚の軸の位置 [x, z]・台の上の面の高さ */
const FORKS = [
  { s: 1, m: [259, 338], hub: [87, -103], y: -72 },
  { s: -1, m: [262, 330], hub: [89, -101], y: -64 },
] as const;
/** 台の中心線の z・幅の半分・上の面の高さ（x: G 線の側 −96 → E 線の側 92） */
const restT = (x: number) => clamp((x + 96) / 188, 0, 1);
const restZ = (x: number) => -101 - 7 * restT(x) - 9 * sin(Math.PI * restT(x));
const restW = (x: number) => 21 - 6 * smooth(0.1, 0.8, restT(x));
const restY = (x: number) => {
  const t = restT(x);
  return (
    -64 -
    8 * smooth(0.3, 0.9, t) +
    6 * sin(Math.PI * clamp(t / 0.62, 0, 1)) -
    4 * sin(Math.PI * clamp((t - 0.5) / 0.5, 0, 1))
  );
};
/** 台に沿う板: 上の面から y0〜y1 下、幅を k だけ広げる */
const restSlab = (x: number, y: number, z: number, y0: number, y1: number, k: number, r: number) => {
  const w = restW(x) + k,
    ex = max(abs(x + 2) - (94 + k - w), 0),
    q = hypot(ex, z - restZ(x)) - w,
    v = abs(y - restY(x) + (y0 + y1) / 2) - (y1 - y0) / 2;
  return box(q + r, v + r, -1, r) * 0.8;
};
const TX = [14.3, 4.75, -4.75, -14.3];
export const PARTS: Part[] = [
  {
    mat: 'belly',
    above: false,
    b: [-105, 105, -34, 17, -161, 199],
    f: (x, y, z) => {
      const e = at(gBody, z, x);
      if (e > 3) return e;
      /* 側板は表板・裏板の縁より内側に入る */
      const d = e + 2.6 * smooth(-4.4, -5.4, y) * smooth(-29.6, -28.6, y),
        top = (y - archAt(x, z)) * 0.86,
        /* 縁を丸める */
        a = max(d + 1.2, 0),
        c = max(top + 1.2, 0),
        s =
          min(max(d, top), 0) === 0 || a > 0 || c > 0
            ? hypot(a, c) - 1.2 + min(max(d + 1.2, top + 1.2), 0)
            : max(d, top),
        hole = at(gF, z, abs(x));
      return max(s, -33 - y, -max(hole, -y - 6)) * 0.8;
    },
  },
  {
    mat: 'ebony',
    above: true,
    b: [-21.5, 21.5, 16, 39, 57, 328.5],
    f: (x, y, z) => {
      const under = 26 - 12.5 * ((z - ZF) / 270) * 0.6;
      return (
        box(abs(x) - boardW(z) + 0.8, max(y - boardY(x, z), under - 5 - y) + 0.8, abs(z - 193) - 135 + 0.8, 0.8) * 0.9
      );
    },
  },
  {
    mat: 'ebony',
    above: true,
    b: [-12.5, 12.5, 12, 28.6, 327, 334],
    f: (x, y, z) => box(abs(x) - 11.4, max(y - boardY(x, 328) - 0.4, 14 - y), abs(z - 330.6) - 1.8, 0.8),
  },
  {
    mat: 'maple',
    above: false,
    b: [-19.6, 19.6, -22, 24, 190, 452],
    f: (x, y, z) => {
      const ax = abs(x);
      let d = 1e9;
      /* ネック */
      if (z < 345) {
        const w = min(boardW(z), 13) - 0.6;
        d = box(ax - w + 6, abs(y - 13) - 9 + 6, abs(z - 262) - 72 + 6, 6);
      }
      /* 糸巻き箱（溝つき）: 先へ行くほど浅い */
      if (z > 318) {
        const t = clamp((z - ZN) / 78, 0, 1),
          lo = -3 - 10 * t,
          hi = 20 - 5 * t,
          b = box(ax - wall(z) + 2, abs(y - (lo + hi) / 2) - (hi - lo) / 2 + 2, abs(z - 369.5) - 40 + 2, 2),
          slot = box(ax - (wall(z) - 5.6), lo + 6 - y, abs(z - 368) - 34, 1);
        d = min(d, max(b, -slot));
      }
      /* 糸巻き箱の背から渦巻きの始まりまで */
      if (z > 390) d = min(d, box(ax - 9.4 + 2, abs(y + 13.5) - 5.5 + 2, abs(z - 410) - 13 + 2, 2));
      if (z > 395)
        for (const s of SPIRAL) {
          /* 外の面に、中央の稜線をはさむ 2 本の溝 */
          const r = hypot(z - s.z, y - s.y) - s.r + 0.22 * s.r * sin(Math.PI * clamp(ax / s.w, 0, 1)) ** 2,
            q = ax - s.w,
            a = max(r + 0.9, 0),
            c = max(q + 0.9, 0),
            e = min(max(r, q) + 0.9, 0) + sqrt(a * a + c * c) - 0.9;
          if (e < d) d = e;
        }
      return d * 0.95;
    },
  },
  ...PEGS.map((g): Part => {
    const s = g.s <= 1 ? 1 : -1,
      z0 = ZN + g.d,
      w = wall(z0),
      y0 = 11 - 5 * (g.d / 78);
    return {
      mat: 'ebony',
      above: false,
      b: [s > 0 ? -w - 4 : -w - 29, s > 0 ? w + 29 : w + 4, y0 - 7, y0 + 7, z0 - 11, z0 + 11],
      f: (x, y, z) => {
        const a = s * x - w,
          dz = z - z0,
          dy = y - y0,
          sh = max(hypot(dy, dz) - 3.1, a - 12, -a - 2 * w - 3),
          p = at(gPeg, a, dz),
          th = 3.4 + 1 * smooth(0, 5, -p),
          u = max(p + 1.6, 0),
          v = max(abs(dy) - th + 1.6, 0),
          head = max(min(max(p, abs(dy) - th) + 1.6, 0) + hypot(u, v) - 1.6, 8 - a),
          ring = max(hypot(dy, dz) - 4.7, abs(a - 5.6) - 1);
        return min(sh, head, ring) * 0.9;
      },
    };
  }),
  {
    mat: 'bridge',
    above: true,
    b: [-22.8, 22.8, 13, 48, -0.6, 4.6],
    f: (x, y, z) => {
      const v = y - 14,
        t = 4.2 - 2.7 * clamp(v / 33, 0, 1),
        d = at(gBridge, x, v),
        q = abs(z - t / 2) - t / 2,
        a = max(d + 0.3, 0),
        c = max(q + 0.3, 0);
      return (min(max(d, q) + 0.3, 0) + sqrt(a * a + c * c) - 0.3) * 0.9;
    },
  },
  {
    mat: 'ebony',
    above: false,
    b: [-20.5, 20.5, 12, 31, -147, -46],
    f: (x, y, z) => {
      const end = z < -138 ? ((-138 - z) / 8) ** 2 * 5 : 0;
      return (
        box(
          abs(x) - tailW(z) + end + 1.2,
          max(y - tailTop(x, z), tailTop(x, z) - 5 - y) + 1.2,
          abs(z + 96.5) - 49.5 + 1.2,
          1.2,
        ) * 0.85
      );
    },
  },
  {
    mat: 'bone',
    above: false,
    b: [-18.6, 18.6, 18, 33, -52.6, -49.4],
    f: (x, y, z) =>
      box(abs(x) - 17.6, max(y - tailTop(x, z) - 0.9, tailTop(x, z) - 3 - y), abs(z + 51) - 0.5, 0.6) * 0.85,
  },
  ...TX.map((x0): Part => {
    const y0 = tailTop(x0, -60);
    return {
      mat: 'steel',
      above: false,
      b: [x0 - 4, x0 + 4, y0 - 2, y0 + 11, -76, -51],
      f: (x, y, z) => {
        const p = [x, y, z];
        return min(
          capsule(p, [x0, y0 + 2.6, -54], [x0, y0 + 2.2, -68], 1.9),
          max(hypot(x - x0, z + 71) - 1.3, y - y0 - 4, y0 - y),
          max(hypot(x - x0, z + 71) - 3.2, abs(y - y0 - 4) - 1.4),
        );
      },
    };
  }),
  {
    mat: 'cord',
    above: false,
    b: [-5, 5, 4, 22, -160, -140],
    f: (x, y, z) => capsule([abs(x), y, z], [3, 16, -142], [2.4, 4.8, -157], 1),
  },
  {
    mat: 'ebony',
    above: false,
    b: [-16, 16, -4, 7, -161, -150],
    f: (x, y, z) => box(abs(x) - 14.4, abs(y - 1.4) - 3.4, abs(z + 156) - 2.4, 0.8),
  },
  {
    mat: 'ebony',
    above: false,
    b: [-7, 7, -23, -9, -174, -157],
    f: (x, y, z) => min(max(hypot(x, y + 16) - 3.6, abs(z + 161) - 4), hypot(x, y + 16, (z + 165) * 1.5) - 4.6) * 0.8,
  },
  {
    mat: 'ebony',
    above: false,
    b: [-104, 0, 2, 30, -166, -88],
    f: (x, y, z) => {
      const d = at(gChin, z, x);
      if (d > 3) return d;
      /* 縁が高く、内側がくぼんだ皿 */
      const top = 25 - at(gDish, z, x) + 0.03 * (x + 50),
        a = max(d + 2, 0),
        c = max(max(y - top, 15 - y) + 2, 0);
      return (min(max(d, y - top, 15 - y) + 2, 0) + hypot(a, c) - 2) * 0.8;
    },
  },
  ...CHIN_CLAMPS.map((w0): Part => {
    let k = 1;
    const o = crPts(OUTLINE, 20).filter(([m]) => m > 330);
    for (let i = 1; i < o.length - 1; i++) if (abs(o[i][1] - w0) < abs(o[k][1] - w0)) k = i;
    const z0 = BRIDGE_M - o[k][0],
      nz = -(o[k + 1][1] - o[k - 1][1]),
      nx = -(o[k + 1][0] - o[k - 1][0]),
      l = hypot(nz, nx),
      a = [-w0 + (4 * nx) / l, 14, z0 + (4 * nz) / l],
      b = [-w0 - (2.6 * nx) / l, 14, z0 - (2.6 * nz) / l],
      /* 胴の外側を下へ降りる側の端 */
      q = b[2] < a[2] ? b : a;
    return {
      mat: 'steel',
      above: false,
      b: [-w0 - 9, -w0 + 9, -34, 18, z0 - 9, z0 + 9],
      f: (x, y, z) => min(capsule([x, y, z], a, b, 2.2), capsule([x, y, z], q, [q[0], -30, q[2]], 2.2)),
    };
  }),
  {
    mat: 'resin',
    above: false,
    b: [-100, 96, -88, -52, -135, -84],
    f: (x, y, z) => restSlab(x, y, z, 0, 4, 0, 1.2),
  },
  {
    mat: 'foam',
    above: false,
    b: [-102, 98, -100, -56, -137, -82],
    f: (x, y, z) => restSlab(x, y, z, 4, 15, 1.5, 4),
  },
  ...FORKS.flatMap((g): Part[] => {
    const at = (m: number, out: number, y: number) => {
        const q = rimAt(m);
        return [g.s * (q.x + q.nx * out), y, q.z + q.nz * out];
      },
      hub = [g.s * g.hub[0], REST_Y - 6, g.hub[1]],
      z0 = min(...g.m.map((m) => at(m, 6, 0)[2])),
      z1 = max(...g.m.map((m) => at(m, 6, 0)[2])),
      bx = (a: number, b: number) => (g.s > 0 ? [a, b] : [-b, -a]);
    return [
      {
        mat: 'resin',
        above: false,
        b: [...bx(66, 112), g.y - 4, REST_Y + 3, z0 - 8, z1 + 8],
        f: (x, y, z) => {
          const p = [x, y, z];
          return min(
            capsule(p, hub, at(g.m[0], -5, REST_Y - 2), 3.8),
            capsule(p, hub, at(g.m[1], -5, REST_Y - 2), 3.8),
            max(hypot(x - hub[0], z - hub[2]) - 4.4, y - hub[1], g.y - 1 - y),
          );
        },
      },
      ...g.m.map((m): Part => {
        const a = at(m, -6, REST_Y),
          c = at(m, 4.6, REST_Y),
          e = at(m, 4.6, -23);
        return {
          mat: 'rubber',
          above: false,
          b: [min(a[0], c[0]) - 6, max(a[0], c[0]) + 6, REST_Y - 6, -17, min(a[2], c[2]) - 6, max(a[2], c[2]) + 6],
          f: (x, y, z) => min(capsule([x, y, z], a, c, 4.4), capsule([x, y, z], c, e, 4.2)),
        };
      }),
    ];
  }),
];

/** いちばん近い部品までの距離 */
export function map(x: number, y: number, z: number, hit?: { i: number }): number {
  let d = 1e9;
  for (let i = 0; i < PARTS.length; i++) {
    const b = PARTS[i].b,
      bx = max(b[0] - x, x - b[1], 0),
      by = max(b[2] - y, y - b[3], 0),
      bz = max(b[4] - z, z - b[5], 0),
      q = bx * bx + by * by + bz * bz;
    if (q >= d * d) continue;
    /* 箱から離れている間は、箱までの距離で進む */
    const v = q > 16 ? sqrt(q) : PARTS[i].f(x, y, z);
    if (v < d) {
      d = v;
      if (hit) hit.i = i;
    }
  }
  return d;
}

/* ---------- 木の模様 ---------- */
const rnd = mulberry32(5),
  NOISE = Float32Array.from({ length: 4096 }, () => rnd());
const n2 = (x: number, y: number) => {
  const i = floor(x),
    j = floor(y),
    u = x - i,
    w = y - j,
    g = (a: number, b: number) => NOISE[(((a * 73 + b * 1031) % 4096) + 4096) % 4096],
    s = u * u * (3 - 2 * u),
    t = w * w * (3 - 2 * w);
  return (g(i, j) * (1 - s) + g(i + 1, j) * s) * (1 - t) + (g(i, j + 1) * (1 - s) + g(i + 1, j + 1) * s) * t;
};
type C3 = [number, number, number];
const lerp = (a: C3, b: C3, t: number): C3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** 素材の色（線形）・つや・つやの鋭さ */
function surface(m: Mat, x: number, y: number, z: number): { c: C3; s: number; e: number } {
  if (m === 'belly') {
    const d = -at(gBody, z, x),
      /* スプルースの年輪: 中央で細かく、外へ広い。1 本ごとに濃さが違う */
      u = abs(x) + 0.7 * n2(z / 60, x / 9),
      ring = u / (1.5 + u / 70),
      f = ring - floor(ring),
      dark =
        smooth(0.45, 0.95, f) *
        (1 - smooth(0.95, 1, f)) *
        (0.35 + 0.65 * NOISE[(floor(ring) * 7 + (x > 0 ? 3 : 900)) & 4095]),
      worn = smooth(10, 60, d) * (0.75 + 0.25 * n2(x / 26 + 9, z / 34));
    let c = lerp([0.21, 0.058, 0.014], [0.49, 0.168, 0.04], worn);
    c = lerp(c, [0.15, 0.042, 0.01], 0.55 * dark);
    if (y < -2.2) c = lerp([0.2, 0.06, 0.016], [0.3, 0.1, 0.03], n2(z / 3, y / 30));
    /* パーフリング */
    const p = abs(d - 4.4);
    if (y > -2.2 && p < 0.85) c = p < 0.3 ? [0.5, 0.3, 0.13] : [0.02, 0.009, 0.004];
    if (y < archAt(x, z) - 0.7 && at(gF, z, abs(x)) < 0.6)
      c = y > archAt(x, z) - 3.2 ? [0.42, 0.2, 0.08] : [0.012, 0.005, 0.002];
    return { c, s: 0.5, e: 60 };
  }
  if (m === 'maple') {
    const f = 0.5 + 0.5 * sin(z * 0.95 + 1.6 * n2(x / 7, z / 9) + x * 0.05);
    return {
      c: lerp([0.24, 0.07, 0.017], [0.46, 0.17, 0.045], 0.25 + 0.6 * f * n2(z / 5, x / 14 + 4) + 0.2),
      s: 0.5,
      e: 60,
    };
  }
  if (m === 'bridge') {
    const f = n2(x * 0.7, y * 3.2);
    return { c: lerp([0.74, 0.45, 0.19], [0.92, 0.61, 0.29], f), s: 0.08, e: 12 };
  }
  if (m === 'bone') return { c: [0.72, 0.62, 0.42], s: 0.2, e: 30 };
  if (m === 'steel') return { c: [0.42, 0.44, 0.46], s: 0.9, e: 40 };
  if (m === 'cord') return { c: [0.02, 0.018, 0.016], s: 0.2, e: 20 };
  /* 肩当て: 弦と弓より目立たないように、つやの弱い暗い色にする */
  if (m === 'resin') return { c: [0.03, 0.029, 0.03], s: 0.16, e: 14 };
  if (m === 'rubber') return { c: [0.062, 0.05, 0.042], s: 0.06, e: 8 };
  if (m === 'foam') return { c: [0.026, 0.025, 0.029], s: 0.02, e: 6 };
  const g = n2(x * 2.2, z / 16);
  return { c: lerp([0.026, 0.018, 0.015], [0.048, 0.034, 0.028], g), s: 0.34, e: 26 };
}

/* ---------- 光 ---------- */
const nrm = (a: number[]) => {
  const l = hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** 主な光: E 線の側・上・渦巻きの側から */
const KEY = nrm([0.42, 1, 0.5]);
/** 光線 1 本の色（線形）と、当たった部品。当たらなければ null */
export function trace(o: number[], d: number[], tMax: number): { c: C3; above: boolean } | null {
  const hit = { i: -1 };
  let t = 0,
    ok = false;
  for (let k = 0; k < 260 && t < tMax; k++) {
    const v = map(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t, hit);
    /* 壁に沿って進む光線は歩幅が縮むので、進むほど当たりを広く取る */
    if (v < 0.03 + (k > 90 ? 0.004 * (k - 90) : 0)) {
      ok = true;
      break;
    }
    t += v;
  }
  if (!ok) return null;
  const part = PARTS[hit.i],
    x = o[0] + d[0] * t,
    y = o[1] + d[1] * t,
    z = o[2] + d[2] * t,
    e = part.mat === 'belly' && y > -1 ? 0.7 : 0.12,
    n = nrm([
      part.f(x + e, y, z) - part.f(x - e, y, z),
      part.f(x, y + e, z) - part.f(x, y - e, z),
      part.f(x, y, z + e) - part.f(x, y, z - e),
    ]),
    { c, s, e: sharp } = surface(part.mat, x, y, z),
    px = x + n[0] * 0.25,
    py = y + n[1] * 0.25,
    pz = z + n[2] * 0.25;
  /* 柔らかい影 */
  let sh = 1;
  for (let q = 0.6, k = 0; k < 28 && q < 90; k++) {
    const v = map(px + KEY[0] * q, py + KEY[1] * q, pz + KEY[2] * q);
    sh = min(sh, (9 * v) / q);
    if (sh < 0.02) {
      sh = 0;
      break;
    }
    q += clamp(v, 0.8, 12);
  }
  /* すき間の暗さ */
  let ao = 0;
  for (const [q, w] of [
    [1.2, 0.34],
    [3, 0.2],
    [7, 0.11],
    [14, 0.05],
  ])
    ao += ((w * max(0, q - map(px + n[0] * q, py + n[1] * q, pz + n[2] * q))) / q) * 1.6;
  const occ = clamp(1 - ao, 0.12, 1),
    ndl = max(0, n[0] * KEY[0] + n[1] * KEY[1] + n[2] * KEY[2]),
    dn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2],
    r = [d[0] - 2 * dn * n[0], d[1] - 2 * dn * n[1], d[2] - 2 * dn * n[2]],
    fr = 0.05 + 0.95 * (1 - max(0, -dn)) ** 5,
    /* 演奏者の側からの弱い光 */
    back = max(0, -0.25 * n[0] + 0.35 * n[1] - 0.9 * n[2]),
    diff = 0.96 * ndl * sh + (0.22 + 0.17 * n[1] + 0.52 * back) * occ,
    /* 四角い大きな灯りの映り込み */
    rk = r[0] * KEY[0] + r[1] * KEY[1] + r[2] * KEY[2],
    spec =
      s *
      ((0.3 + 0.7 * sh) * (0.9 * max(0, rk) ** sharp + 0.12 * smooth(0.75, 0.97, rk)) +
        0.16 * fr * occ * max(0, r[1] + 0.2));
  return {
    c: [c[0] * diff + spec * 0.5, c[1] * diff + spec * 0.47, c[2] * diff + spec * 0.42],
    above: part.above,
  };
}
