/**
 * 場面「球と波板」。波板の床に金属の球を置き、奥に手すりと天井の灯り。
 * 目の高さは 1.2 m。灯りが動き、波板の山と球に細い光が映る。形も色も式で決め、表は使わない
 */
import type { RGB, Scene } from '../methods';
import { mix, sstep, TAU } from './bake';
import type { V3 } from './metal-kit';

interface MetalSt {
  /** カメラの横の位置 [m] */
  cx: number;
  /** 灯りの位置 [m]（カメラの足もとが原点、y 上、z 奥） */
  lx: number;
  ly: number;
  lz: number;
}
export function ball(): Scene<MetalSt> {
  const HZ = 66,
    F = 200,
    KZ = 240;
  const I = { WALL: 1, TUBE: 2, FLOOR: 3, BALL: 4, RAIL: 5, POST: 6 };
  const BZ = 3.4,
    RZ = 6,
    WZ = 14;
  const yOf = (z: number) => HZ + KZ / z;
  const radius = 0.57,
    BR = (F * radius) / BZ,
    BY = yOf(BZ) - BR,
    BX = 205,
    ballX = ((BX - 160) * BZ) / F;
  const RB = yOf(RZ),
    RT = RB - (F * 1.2) / RZ,
    RM = RB - (F * 0.5) / RZ,
    RTH = (F * 0.045) / RZ,
    PW = (F * 0.05) / RZ;
  const sh = (z: number, st: MetalSt) => (-F * st.cx) / z;
  const norm = (v: V3): V3 => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** 点 P の明るさ（Blinn-Phong）。n 法線、base 地の色、ex 鋭さ、ks 強さ */
  function lit(P: V3, n: V3, base: RGB, ex: number, ks: number, st: MetalSt): RGB {
    const L = norm([st.lx - P[0], st.ly - P[1], st.lz - P[2]]),
      V = norm([st.cx - P[0], 1.2 - P[1], -P[2]]),
      H = norm([L[0] + V[0], L[1] + V[1], L[2] + V[2]]),
      nd = Math.max(0, dot(n, L)),
      sp = Math.max(0, dot(n, H)) ** ex * ks;
    return [base[0] * (0.18 + 0.7 * nd) + sp, base[1] * (0.18 + 0.7 * nd) + sp, base[2] * (0.2 + 0.7 * nd) + sp * 0.95];
  }
  /** 上半球には天井の照明と壁、下半球には床に届いた位置の波板を映す */
  function env(R: V3, P: V3): RGB {
    if (R[1] >= 0) {
      const h = R[1];
      if (Math.abs(h - 0.56) < 0.045 && Math.abs(R[0]) > 0.08 && Math.abs(R[0]) < 0.79) return [1.4, 1.4, 1.3];
      if (h > 0.7) return mix([0.12, 0.17, 0.25], [0.54, 0.67, 0.8], (h - 0.7) / 0.3);
      return mix([1, 0.89, 0.69], [0.19, 0.24, 0.34], sstep(0, 0.52, h));
    }
    const x = P[0] - (P[1] * R[0]) / R[1],
      stripe = 0.12 * Math.cos((x * TAU) / 0.2) * sstep(0, -0.45, R[1]),
      s = (0.3 + stripe + 0.35 * R[1] ** 2) * sstep(-0.1, 0.35, P[1]);
    return [s, s * 1.09, s * 1.23];
  }
  const lampX = (x: number, st: MetalSt) => Math.abs(Math.abs(x - sh(WZ, st) - 160) - 76);
  return {
    key: 'ball',
    init() {},
    state(t, mv) {
      const u = mv ? t : 2;
      return {
        cx: mv ? 0.25 * Math.sin(t * 0.3) : 0,
        lx: 1.6 * Math.sin(u * 0.45),
        ly: 1.4,
        lz: 9 + 3 * Math.cos(u * 0.45),
      };
    },
    top(sx, sy, st) {
      let id = sy < yOf(WZ) ? I.WALL : I.FLOOR;
      if (Math.abs(sy - 21) < 0.9 && lampX(sx, st) < 53) id = I.TUBE;
      if (Math.abs(sy - RT) < RTH || Math.abs(sy - RM) < RTH) id = I.RAIL;
      const px = sx - sh(RZ, st);
      if (sy > RT - RTH && sy < RB && Math.abs(px - 56 * Math.round(px / 56)) < PW) id = I.POST;
      if (Math.hypot(sx - BX - sh(BZ, st), sy - BY) < BR) id = I.BALL;
      return id;
    },
    shade(id, sx, sy, st) {
      switch (id) {
        case I.WALL: {
          const x = lampX(sx, st),
            d = sy - 21;
          /* 天井から吊った照明の枠・壁の継ぎ目・巾木 */
          if ((d < -1 && d > -4 && x < 55) || (d < -4 && Math.abs(x - 39) < 0.7)) return [0.08, 0.1, 0.14];
          if (sy > yOf(WZ) - 3 || x > 75 || x < 0.7) return [0.13, 0.17, 0.22];
          const glow = 1 / (1 + (d * d + Math.max(0, x - 49) ** 2) / 150);
          return mix([0.13, 0.18, 0.26], [0.84, 0.85, 0.84], 0.56 * glow + 0.14 * (sy / HZ));
        }
        case I.TUBE:
          return [1, 0.98, 0.9];
        case I.FLOOR: {
          /* 波板: 0.2 m ごとの山。山の傾きで法線が傾く */
          const z = KZ / (sy - HZ),
            X = ((sx - 160) * z) / F + st.cx,
            s = 0.9 * Math.cos((X * TAU) / 0.2);
          const floor = lit([X, 0, z], norm([-s, 1, 0]), [0.36, 0.43, 0.54], 90, 1.6, st);
          /* 球の接地部から光源の反対側へ影を伸ばす。奥の側は接地部のまわりだけ */
          if (z < BZ + 0.72) {
            const dz = BZ - z,
              dx = X - ballX - ((ballX - st.lx) * Math.max(0, dz)) / (st.lz - BZ),
              shadow = sstep(0.52, 0.1, dx * dx + (dz > 0 ? 0.55 : 1) * dz * dz);
            return mix(floor, [0.02, 0.03, 0.06], shadow);
          }
          return floor;
        }
        case I.BALL: {
          const bx = BX + sh(BZ, st),
            nx = (sx - bx) / BR,
            ny = -(sy - BY) / BR,
            nz = -Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
          const n: V3 = [nx, ny, nz],
            R: V3 = [-2 * nz * nx, -2 * nz * ny, 1 - 2 * nz * nz];
          const P: V3 = [ballX + nx * radius, radius + ny * radius, BZ + nz * radius];
          const e = env(R, P),
            l = lit(P, n, [0.05, 0.05, 0.05], 2400, 4, st);
          const rim = 0.52 * (1 + nz) ** 3;
          return [e[0] + l[0] + rim, e[1] + l[1] + rim, e[2] + l[2] + rim];
        }
        case I.RAIL: {
          const cy = Math.abs(sy - RT) < RTH ? RT : RM,
            u = (sy - cy) / RTH,
            n: V3 = [0, -u, -Math.sqrt(Math.max(0, 1 - u * u))];
          const l = lit([((sx - 160) * RZ) / F + st.cx, cy === RT ? 1.2 : 0.5, RZ], n, [0.5, 0.52, 0.55], 500, 3, st);
          return mix(l, [0.83, 0.9, 1], sstep(0.1, -0.8, u));
        }
        case I.POST: {
          const px = sx - sh(RZ, st),
            u = (px - 56 * Math.round(px / 56)) / PW,
            n: V3 = [u, 0, -Math.sqrt(Math.max(0, 1 - u * u))];
          const l = lit([((sx - 160) * RZ) / F + st.cx, 0.6, RZ], n, [0.5, 0.52, 0.55], 500, 3, st);
          return mix(l, [0.64, 0.72, 0.84], sstep(0.55, 0, Math.abs(u + 0.4)));
        }
      }
      return [1, 0, 1];
    },
    prev(id, sx, sy, st, ps) {
      const d = (z: number): [number, number] => [sx + (F * (st.cx - ps.cx)) / z, sy];
      if (id === I.WALL || id === I.TUBE) return d(WZ);
      if (id === I.FLOOR) return d(KZ / (sy - HZ));
      if (id === I.BALL) return d(BZ);
      return d(RZ);
    },
  };
}
