/**
 * 部屋の図の視点（DOM に依存しない）: 部屋の座標 [m] から canvas の画素への、遠近のある射影。南の正面の上から北を見る。
 * 射影は 3×4 の行列（画素 X・Y の分子と分母）で持ち、高さを決めた水平面では逆に画素から位置を求められる
 */
import type { Vec3 } from './room';

export interface View {
  /** 見下ろす角度 [rad]（π/2 で真上から） */
  down: number;
  /** 目までの距離（床の対角線を 1 として） */
  eye: number;
}

export interface Camera {
  /** 1 m あたりの画素の数（部屋の中央、聞き手の高さ） */
  k: number;
  /** 位置 [m] の画素 */
  pt: (x: number, y: number, z: number) => [number, number];
  /** 高さ z の水平面の上で、画素が指す位置 */
  at: (px: number, py: number, z: number) => [number, number];
  /** WebGL の行列（列優先）。w × h の画素の canvas に合わせてある */
  gl: Float32Array;
  /** 目の向き（部屋から目へ） */
  eye: Vec3;
  /** 目の位置 [m] */
  from: Vec3;
}

/** fit の点がすべて余白の内側に入るように、大きさと位置を合わせる */
export function camera(
  v: View,
  dim: Vec3,
  fit: readonly Vec3[],
  W: number,
  H: number,
  pad: number,
  zk: number,
): Camera {
  const [Lx, Ly, Lz] = dim,
    size = Math.hypot(Lx, Ly),
    c: Vec3 = [Lx / 2, Ly / 2, 0],
    se = Math.sin(v.down),
    ce = Math.cos(v.down),
    /* 右・上・手前の向き */
    R: Vec3 = [1, 0, 0],
    U: Vec3 = [0, se, ce],
    B: Vec3 = [0, -ce, se],
    D = v.eye * size,
    dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    /* 行ごとに [x, y, z, 1] の係数 */
    row = (a: Vec3, o = 0) => [a[0], a[1], a[2], o - dot(a, c)],
    ru = row(R),
    rv = row(U),
    /* 分母: 目からの奥行き ÷ D */
    rw = row([-B[0] / D, -B[1] / D, -B[2] / D], 1),
    ap = (r: readonly number[], x: number, y: number, z: number) => r[0] * x + r[1] * y + r[2] * z + r[3];
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const [x, y, z] of fit) {
    const w = ap(rw, x, y, z),
      a = ap(ru, x, y, z) / w,
      b = ap(rv, x, y, z) / w;
    x0 = Math.min(x0, a);
    x1 = Math.max(x1, a);
    y0 = Math.min(y0, b);
    y1 = Math.max(y1, b);
  }
  const s = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (y1 - y0)),
    ox = W / 2 - (s * (x0 + x1)) / 2,
    oy = H / 2 + (s * (y0 + y1)) / 2,
    /* 画素の行: X = (s·u + ox·w) / w、Y = (−s·v + oy·w) / w */
    px = ru.map((q, i) => s * q + ox * rw[i]),
    py = rv.map((q, i) => -s * q + oy * rw[i]),
    pt = (x: number, y: number, z: number): [number, number] => {
      const w = ap(rw, x, y, z);
      return [ap(px, x, y, z) / w, ap(py, x, y, z) / w];
    },
    at = (X: number, Y: number, z: number): [number, number] => {
      /* (px − X·rw)·p = 0 と (py − Y·rw)·p = 0 を x・y について解く */
      const e = px.map((q, i) => q - X * rw[i]),
        f = py.map((q, i) => q - Y * rw[i]),
        g = -(e[2] * z + e[3]),
        h = -(f[2] * z + f[3]),
        d = e[0] * f[1] - e[1] * f[0];
      return [(g * f[1] - e[1] * h) / d, (e[0] * h - g * f[0]) / d];
    },
    /* 奥行き: 手前ほど小さく。広い地面まで入るように取る */
    far = 12 * size + Lz,
    rd = row([-B[0] / far, -B[1] / far, -B[2] / far]),
    m = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    m[4 * i] = (2 * px[i]) / W - rw[i];
    m[4 * i + 1] = rw[i] - (2 * py[i]) / H;
    m[4 * i + 2] = rd[i];
    m[4 * i + 3] = rw[i];
  }
  const w = ap(rw, c[0], c[1], zk);
  return { k: s / w, pt, at, gl: m, eye: B, from: [c[0] + D * B[0], c[1] + D * B[1], c[2] + D * B[2]] };
}
