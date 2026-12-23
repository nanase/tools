/**
 * 金属の物の下ごしらえ。回して削った形・押し出した形・管を視線と交わらせ、
 * 点ごとに「部品の番号・動かない映り込みの色・反射の向き」を持つ表にする。動く灯りの光だけを、描くたびに足す
 */
import type { RGB } from '../methods';

export type V3 = readonly [number, number, number];

/** 天井の支点から下がる灯りの揺れ。[sin, cos] は真下からの傾き */
export type Swing = readonly [number, number];
/** 支点までの長さ len と、支点の真下からの横のずれ x から */
export const swing = (x: number, len: number): Swing => {
  const s = x / len;
  return [s, Math.sqrt(1 - s * s)];
};
/** 画面の点を、支点 (px, py) のまわりに回して、灯りが真下に下がっているときの点へ直す。dir = -1 で元へ戻す */
export const unswing = (x: number, y: number, px: number, py: number, [s, c]: Swing, dir = 1): [number, number] => {
  const dx = x - px,
    dy = y - py,
    q = s * dir;
  return [px + dx * c - dy * q, py + dx * q + dy * c];
};
export const norm = (x: number, y: number, z: number): V3 => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

/** 目の位置（X = 0, 高さ eye, z = 0）と地平線の行、焦点距離 */
export interface Cam {
  eye: number;
  hz: number;
  f: number;
}
interface Hit {
  t: number;
  n: V3;
}
/** 視線 (dx, dy, 1)·t と物の交わり。目の高さを足した位置で考える */
type Trace = (dx: number, dy: number, eye: number) => Hit | null;
export interface Prim {
  /** 部品の番号（層の中で 1 から） */
  id: number;
  /** 素材の番号 */
  mat: number;
  hit: Trace;
}

/** 折れ線 [高さ, 半径] をなめらかな表にする */
function profile(q: readonly (readonly [number, number])[], n: number, smooth: boolean) {
  const h0 = q[0][0],
    h1 = q[q.length - 1][0],
    r = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const h = h0 + ((h1 - h0) * i) / n;
    let k = 0;
    while (k < q.length - 2 && h > q[k + 1][0]) k++;
    const u = (h - q[k][0]) / (q[k + 1][0] - q[k][0] || 1);
    if (!smooth) r[i] = q[k][1] + (q[k + 1][1] - q[k][1]) * u;
    else {
      /* 前後の点も使う 3 次の補間 */
      const a = q[Math.max(0, k - 1)][1],
        b = q[k][1],
        c = q[k + 1][1],
        d = q[Math.min(q.length - 1, k + 2)][1];
      r[i] = Math.max(0, b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))));
    }
  }
  return { h0, h1, r, max: r.reduce((a, v) => Math.max(a, v), 0) };
}

/**
 * 縦の軸 (X, Z) のまわりに回した形。q は下から上への [高さ, 半径]。
 * open を付けると上が開いた器になり、内側も見える。bump は表面の細かな凹凸（法線の傾き）
 */
export function lathe(
  id: number,
  mat: number,
  X: number,
  Z: number,
  q: readonly (readonly [number, number])[],
  o: {
    open?: boolean;
    smooth?: boolean;
    steps?: number;
    n?: number;
    bump?: (a: number, h: number) => [number, number];
  } = {},
): Prim {
  const n = o.n ?? 400,
    p = profile(q, n, o.smooth ?? true),
    steps = o.steps ?? 34,
    dh = (p.h1 - p.h0) / n;
  const rad = (h: number) => {
    const v = Math.max(0, Math.min(n - 1e-6, (h - p.h0) / dh)),
      i = Math.floor(v);
    return p.r[i] + (p.r[i + 1] - p.r[i]) * (v - i);
  };
  const slope = (h: number) => (rad(h + dh * 1.5) - rad(h - dh * 1.5)) / (3 * dh);
  return {
    id,
    mat,
    hit(dx, dy, eye) {
      /* 一番太い所の円筒と高さの範囲で、調べる区間を絞る */
      const a = dx * dx + 1,
        b = -(dx * X + Z),
        c = X * X + Z * Z - p.max * p.max,
        D = b * b - a * c;
      if (D <= 0) return null;
      const s = Math.sqrt(D);
      let t0 = (-b - s) / a,
        t1 = (-b + s) / a;
      const ya = (p.h0 - eye) / dy,
        yb = (p.h1 - eye) / dy;
      t0 = Math.max(t0, Math.min(ya, yb));
      t1 = Math.min(t1, Math.max(ya, yb));
      if (t1 <= t0) return null;
      const f = (t: number) => {
        const h = eye + dy * t;
        return Math.hypot(dx * t - X, t - Z) - rad(h);
      };
      let ta = t0,
        fa = f(t0 + 1e-5);
      const inner = fa < 0;
      if (inner && !o.open) {
        /* 上か下の平らな面 */
        return { t: t0, n: [0, dy < 0 ? 1 : -1, 0] };
      }
      for (let i = 1; i <= steps; i++) {
        const tb = t0 + ((t1 - t0) * i) / steps,
          fb = f(tb);
        if (inner ? fb >= 0 : fb <= 0) {
          let lo = ta,
            hi = tb;
          for (let k = 0; k < 9; k++) {
            const m = (lo + hi) / 2;
            if (inner ? f(m) >= 0 : f(m) <= 0) hi = m;
            else lo = m;
          }
          const h = eye + dy * hi,
            ex = dx * hi - X,
            ez = hi - Z,
            e = Math.hypot(ex, ez) || 1;
          let nh = -slope(h),
            na = 0;
          if (o.bump) {
            const [u, v] = o.bump(Math.atan2(ex, -ez), h);
            na = u;
            nh += v;
          }
          const k = inner ? -1 : 1;
          return { t: hi, n: norm((k * (ex - na * ez)) / e, k * nh, (k * (ez + na * ex)) / e) };
        }
        ta = tb;
        fa = fb;
      }
      return null;
    },
  };
}

/** 平らな形 g(x, z) < 0 を高さ h0〜h1 に押し出した立体。(X, Z) が形の原点。edge は上の面の角の丸み */
export function solid(
  id: number,
  mat: number,
  X: number,
  Z: number,
  R: number,
  h0: number,
  h1: number,
  g: (x: number, z: number) => number,
  top = mat,
  edge = 0,
): Prim[] {
  const wall = (upper: boolean): Prim => ({
    id: upper ? id + 1 : id,
    mat: upper ? top : mat,
    hit(dx, dy, eye) {
      const a = dx * dx + 1,
        b = -(dx * X + Z),
        D = b * b - a * (X * X + Z * Z - R * R);
      if (D <= 0 || dy >= 0) return null;
      const s = Math.sqrt(D),
        tt = (h1 - eye) / dy,
        t0 = Math.max((-b - s) / a, tt),
        t1 = Math.min((-b + s) / a, (h0 - eye) / dy);
      if (t1 <= t0) return null;
      const f = (t: number) => g(dx * t - X, t - Z),
        grad = (x: number, z: number) => {
          const e = R * 0.004;
          return norm(g(x + e, z) - g(x - e, z), 0, g(x, z + e) - g(x, z - e));
        };
      const f0 = f(t0);
      if (f0 < 0) {
        if (!upper || t0 > tt + 1e-9) return null;
        if (edge && f0 > -edge) {
          const m = grad(dx * t0 - X, t0 - Z),
            k = 0.85 * (1 + f0 / edge);
          return { t: t0, n: norm(m[0] * k, 1, m[2] * k) };
        }
        return { t: t0, n: [0, 1, 0] };
      }
      if (upper) return null;
      let ta = t0;
      for (let i = 1; i <= 40; i++) {
        const tb = t0 + ((t1 - t0) * i) / 40;
        if (f(tb) < 0) {
          let lo = ta,
            hi = tb;
          for (let k = 0; k < 8; k++) {
            const m = (lo + hi) / 2;
            if (f(m) < 0) hi = m;
            else lo = m;
          }
          return { t: hi, n: grad(dx * hi - X, hi - Z) };
        }
        ta = tb;
      }
      return null;
    },
  });
  return [wall(true), wall(false)];
}

/** 点の列に沿う管。r は太さ（列の割合 0〜1 で変えてよい） */
export function tube(id: number, mat: number, pts: readonly V3[], r: number | ((u: number) => number)): Prim {
  /* 隣り合う 2 点ごとの丸い棒（カプセル）として調べる */
  const seg = pts.slice(1).map((b, i) => {
    const a = pts[i],
      ra = typeof r === 'number' ? r : r((i + 0.5) / (pts.length - 1)),
      d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    return {
      a,
      d,
      dd: d[0] ** 2 + d[1] ** 2 + d[2] ** 2,
      r: ra,
      c: [a[0] + d[0] / 2, a[1] + d[1] / 2, a[2] + d[2] / 2] as V3,
    };
  });
  /* 全体を包む球 */
  const c0 = pts.reduce((a, q): V3 => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length, a[2] + q[2] / pts.length], [
      0, 0, 0,
    ] as V3),
    big =
      Math.max(...pts.map((q) => Math.hypot(q[0] - c0[0], q[1] - c0[1], q[2] - c0[2]))) +
      Math.max(...seg.map((q) => q.r));
  return {
    id,
    mat,
    hit(dx, dy, eye) {
      const L2 = dx * dx + dy * dy + 1,
        y0 = c0[1] - eye,
        tb = (c0[0] * dx + y0 * dy + c0[2]) / L2;
      if ((c0[0] - dx * tb) ** 2 + (y0 - dy * tb) ** 2 + (c0[2] - tb) ** 2 > big * big) return null;
      let best: Hit | null = null;
      for (const { a, d, dd, r, c } of seg) {
        /* 視線から遠い棒は先に外す */
        const cy = c[1] - eye,
          tc = (c[0] * dx + cy * dy + c[2]) / L2,
          far = (c[0] - dx * tc) ** 2 + (cy - dy * tc) ** 2 + (c[2] - tc) ** 2,
          lim = r + Math.sqrt(dd) / 2;
        if (far > lim * lim) continue;
        /* 視線と棒の軸が一番近づく所 */
        const ox = -a[0],
          oy = eye - a[1],
          oz = -a[2],
          vd = dx * d[0] + dy * d[1] + d[2],
          vo = dx * ox + dy * oy + oz,
          od = ox * d[0] + oy * d[1] + oz * d[2],
          den = L2 * dd - vd * vd;
        let u = den > 1e-12 ? (L2 * od - vd * vo) / den : 0;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const px = a[0] + d[0] * u,
          py = a[1] + d[1] * u,
          pz = a[2] + d[2] * u,
          t = (px * dx + (py - eye) * dy + pz) / L2,
          ex = dx * t - px,
          ey = eye + dy * t - py,
          ez = t - pz,
          q = r * r - (ex * ex + ey * ey + ez * ez);
        if (q <= 0) continue;
        /* 棒の途中では円筒、端では球として交わる所を出す */
        const mid = u > 0 && u < 1,
          w = Math.sqrt(q / (mid ? Math.max(L2 * 0.05, L2 - (vd * vd) / dd) : L2)),
          th = t - w;
        if (best && th >= best.t) continue;
        let nx = ex - dx * w,
          ny = ey - dy * w,
          nz = ez - w;
        if (mid) {
          const k = (nx * d[0] + ny * d[1] + nz * d[2]) / dd;
          nx -= k * d[0];
          ny -= k * d[1];
          nz -= k * d[2];
        }
        best = { t: th, n: norm(nx, ny, nz) };
      }
      return best;
    },
  };
}

/** 球 */
export const ball = (id: number, mat: number, c: V3, r: number): Prim =>
  tube(id, mat, [c, [c[0] + 1e-6, c[1], c[2]]], r);

/** 細長い球。中心 c、台に平行な軸の向き a [rad]、軸の半分の長さ l、太さ r */
export const oval = (id: number, mat: number, c: V3, a: number, l: number, r: number): Prim => {
  const ca = Math.cos(a),
    sa = Math.sin(a);
  /** 軸の向きを縮めて球にそろえた座標 */
  const to = (x: number, y: number, z: number): V3 => [((x * ca + z * sa) * r) / l, y, -x * sa + z * ca];
  return {
    id,
    mat,
    hit(dx, dy, eye) {
      const d = to(dx, dy, 1),
        o = to(-c[0], eye - c[1], -c[2]),
        A = d[0] ** 2 + d[1] ** 2 + d[2] ** 2,
        B = d[0] * o[0] + d[1] * o[1] + d[2] * o[2],
        D = B * B - A * (o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - r * r);
      if (D <= 0) return null;
      const t = (-B - Math.sqrt(D)) / A,
        u = ((o[0] + d[0] * t) * r) / l,
        w = o[2] + d[2] * t;
      return { t, n: norm(u * ca - w * sa, o[1] + d[1] * t, u * sa + w * ca) };
    },
  };
};

/** 1 つの奥行きにまとめて動く物の表 */
export interface Body {
  /** カメラの動きでずれる量を決める奥行き */
  z: number;
  /** 灯りの向きを決める代表の位置 */
  p: V3;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  id(x: number, y: number): number;
  /** 色。lx, ly, lz は代表の位置から見た灯りの向き、w は灯りの色と強さ */
  color(id: number, x: number, y: number, lx: number, ly: number, lz: number, w: RGB): RGB;
}

/** 素材: 灯りの映り込みの強さ ks と鋭さ ex（大きいほど小さく鋭い）、曇った面に広がる柔らかい光の強さ kd */
export interface Gloss {
  kd: number;
  ks: number;
  ex: number;
  tint: RGB;
}

/**
 * 物をまとめて焼く。look は動かない光での色（位置 P・法線 n・反射の向き R・素材 mat）。
 * box は画面の範囲 [x0, y0, x1, y1]
 */
export function bakeBody(
  cam: Cam,
  z: number,
  p: V3,
  box: readonly [number, number, number, number],
  sc: number,
  prims: readonly Prim[],
  gloss: readonly Gloss[],
  look: (P: V3, n: V3, R: V3, mat: number) => RGB,
): Body {
  const [x0, y0, x1, y1] = box,
    W = Math.ceil((x1 - x0) * sc),
    H = Math.ceil((y1 - y0) * sc),
    ids = new Uint8Array(W * H),
    mats = new Uint8Array(W * H),
    rgb = new Float32Array(W * H * 3),
    ref = new Float32Array(W * H * 3),
    sum = new Float64Array(256 * 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const sx = x0 + (i + 0.5) / sc,
        sy = y0 + (j + 0.5) / sc,
        dx = (sx - 160) / cam.f,
        dy = -(sy - cam.hz) / cam.f || 1e-9;
      let b: Hit | null = null,
        q = prims[0];
      for (const r of prims) {
        const h = r.hit(dx, dy, cam.eye);
        if (h && (!b || h.t < b.t)) {
          b = h;
          q = r;
        }
      }
      if (!b) continue;
      const k = j * W + i,
        o = k * 3,
        l = Math.sqrt(dx * dx + dy * dy + 1),
        vx = dx / l,
        vy = dy / l,
        vz = 1 / l,
        n = b.n,
        dn = 2 * (vx * n[0] + vy * n[1] + vz * n[2]),
        R: V3 = [vx - dn * n[0], vy - dn * n[1], vz - dn * n[2]],
        c = look([dx * b.t, cam.eye + dy * b.t, b.t], n, R, q.mat);
      ids[k] = q.id;
      mats[k] = q.mat;
      rgb.set(c, o);
      ref.set(R, o);
      const s = q.id * 4;
      sum[s] += c[0];
      sum[s + 1] += c[1];
      sum[s + 2] += c[2];
      sum[s + 3]++;
    }
  const idx = (x: number, y: number) => {
    const i = Math.floor((x - x0) * sc),
      j = Math.floor((y - y0) * sc);
    return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
  };
  return {
    z,
    p,
    x0,
    y0,
    x1,
    y1,
    id(x, y) {
      const i = idx(x, y);
      return i < 0 ? 0 : ids[i];
    },
    color(id, x, y, lx, ly, lz, w) {
      let i = idx(x, y);
      if (i < 0 || ids[i] !== id) {
        /* 縁で部品の外に出た点は、近くの同じ部品の色 */
        i = -1;
        for (let r = 0.35; r < 1.1 && i < 0; r += 0.35)
          for (const [ax, ay] of AROUND) {
            const k = idx(x + ax * r, y + ay * r);
            if (k >= 0 && ids[k] === id) {
              i = k;
              break;
            }
          }
        if (i < 0) {
          const s = id * 4,
            n = sum[s + 3] || 1;
          return [sum[s] / n, sum[s + 1] / n, sum[s + 2] / n];
        }
      }
      const o = i * 3,
        g = gloss[mats[i]],
        d = 1 - (ref[o] * lx + ref[o + 1] * ly + ref[o + 2] * lz),
        q = 1 / (1 + d * g.ex),
        b = 1 / (1 + d * 1.9),
        s = g.ks * q * q + g.kd * b * b;
      return [rgb[o] + s * w[0] * g.tint[0], rgb[o + 1] + s * w[1] * g.tint[1], rgb[o + 2] + s * w[2] * g.tint[2]];
    },
  };
}
const AROUND: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.7, 0.7],
  [-0.7, 0.7],
  [0.7, -0.7],
  [-0.7, -0.7],
];
