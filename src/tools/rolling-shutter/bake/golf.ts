/** ゴルフの場面。画面の上での位置を決め、奥行きに合わせて高さを直す（球が z = 0、足はその奥） */

import { mulberry32 as rng } from '@lib/num/rng';
import { GOLF, GOLF_BALL0 } from '../motion';
import { type Mat, Mesh, mat, TEX, type V3 } from './mesh';
import { chain, head, SKIN_TONE, skin } from './people';
import { type Sdf, sCap, sEll, sHull, sU } from './sdf';
import { tree } from './tree';

const FEET_Z = -0.5;
/** 腕とクラブを除いた体。oy は手前へ 1 m 出たときに画面で下がる量（負） */
export function golfer(oy: number): Mesh {
  const M = new Mesh();
  const T = TEX.cloth;
  const at = (x: number, sy: number, z: number): V3 => [x, sy - oy * z, z];
  const pants = mat('#26324a', 0.85, 0, T);
  const shirt = mat('#b3231f', 0.75);
  const Z = FEET_Z;
  const hipZ = Z - 0.1;
  for (const s of [-1, 1]) {
    const hip = at(s * 0.085, 0.95, hipZ);
    const knee: V3 = [s * 0.235, 0.5, Z + 0.09];
    const ank: V3 = [s * 0.335, 0.1, Z - 0.03];
    const P = [hip, knee, ank];
    const leg = sU(0.022, sCap(hip, knee, 0.105, 0.077), sCap(knee, ank, 0.077, 0.063));
    skin(M, leg, P, 0.14, 0.016, pants);
    // 靴
    const sh: Sdf = sU(
      0.03,
      sEll([ank[0] + s * 0.018, 0.045, Z + 0.07], [0.052, 0.045, 0.14]),
      sEll([ank[0], 0.065, Z - 0.03], [0.05, 0.06, 0.07]),
    );
    skin(M, (x, y, z) => Math.max(sh(x, y, z), -y), [[ank[0], 0.05, Z + 0.03]], 0.22, 0.012, mat('#efeee8', 0.35), [
      [(p) => 0.014 - p[1], mat('#24282b', 0.7)],
      [
        (p) =>
          Math.min(
            0.006 - Math.abs(((((p[2] - Z) % 0.03) + 0.03) % 0.03) - 0.015),
            0.022 - Math.abs(p[0] - ank[0] - s * 0.012),
            p[2] - Z - 0.0,
            Z + 0.09 - p[2],
            p[1] - 0.05,
          ),
        mat('#8f959a', 0.6),
      ],
    ]);
  }
  // 腰と胴
  const hip = at(0, 0.93, hipZ + 0.01);
  skin(
    M,
    sU(0.08, sEll(hip, [0.168, 0.11, 0.125]), sEll(at(0, 1.0, hipZ + 0.03), [0.15, 0.09, 0.11])),
    [hip],
    0.24,
    0.018,
    pants,
    [[(p) => p[1] - hip[1] - 0.052, shirt]],
  );
  const shY = GOLF.shoulders[0][1];
  const zS = -0.3;
  const belly = at(0, 1.1, hipZ + 0.1);
  const chest = at(0, 1.3, zS - 0.06);
  // 胴は、高さごとの断面（中心の z・半分の幅・半分の奥行き）をつなぐ
  const zb = hipZ + 0.02;
  const sy = at(0, shY, zS)[1];
  const trunk = sHull([
    [sy + 0.022, zS - 0.01, 0.1, 0.06, 2.2],
    [sy - 0.02, zS - 0.02, 0.165, 0.095, 2.4],
    [sy - 0.13, zS - 0.06, 0.182, 0.125, 2.4],
    [sy - 0.27, (zS + zb) / 2 - 0.02, 0.168, 0.122, 2.3],
    [hip[1] + 0.12, zb + 0.01, 0.16, 0.12, 2.3],
    [hip[1] + 0.02, zb, 0.168, 0.124, 2.3],
  ]);
  const torso = sU(
    0.05,
    (x, y, z) => trunk(x, z, y),
    sCap(at(-0.165, shY - 0.012, zS), at(0.165, shY - 0.012, zS), 0.066, 0.066),
  );
  skin(
    M,
    (x, y, z) => Math.max(torso(x, y, z), hip[1] + 0.055 - y),
    [belly, chest, at(-0.2, shY, zS), at(0.2, shY, zS)],
    0.2,
    0.015,
    shirt,
    [[(p) => Math.min(0.006 - Math.abs(p[0]), p[1] - (chest[1] + 0.03), p[2] - zS), mat('#7e1714', 0.7)]],
  );
  // ベルト
  const by = hip[1] + 0.055;
  M.at({ p: (v) => [v[0] * 1.0, v[1], hipZ + 0.02 + v[2] * 0.76], n: (v) => v }, () =>
    M.lathe(
      [0, by - 0.018, 0],
      [0, 1, 0],
      [
        [0, 0.177],
        [0.036, 0.175],
      ],
      mat('#17191b', 0.4),
      48,
    ),
  );
  M.box([0, by, hipZ + 0.02 + 0.137], [0.05, 0.036, 0.014], mat('#c9b06a', 0.2, 0.9), 0.006);
  // 襟・首・頭
  const nk = at(0, 1.505, zS + 0.045);
  M.at({ p: (v) => v, n: (v) => v }, () =>
    skin(M, chain([at(0, 1.46, zS), at(0, 1.53, zS + 0.07)], [0.056, 0.05]), [nk], 0.13, 0.013, mat(SKIN_TONE, 0.55)),
  );
  M.lathe(
    at(0, 1.462, zS + 0.005),
    [0, 0.86, 0.5],
    [
      [0, 0.085],
      [0.028, 0.068],
      [0.034, 0.062],
    ],
    mat('#efede4', 0.7),
    32,
  );
  const hd = at(0, 1.6, zS + 0.12);
  // 顔は球へ向けて伏せる。目元は帽子のつばに隠れる
  head(M, hd, [-0.12, 0, 1]);
  const cap = mat('#1b2c4c', 0.7, 0, T);
  const cy = hd[1] + 0.045;
  const dome = sEll([hd[0], cy, hd[2] - 0.012], [0.099, 0.088, 0.112]);
  skin(M, (x, y, z) => Math.max(dome(x, y, z), cy - 0.05 - y), [[hd[0], cy, hd[2]]], 0.17, 0.012, cap, [
    [
      (p) => Math.min(0.016 - Math.abs(p[0] + 0.012), 0.012 - Math.abs(p[1] - cy - 0.042), p[2] - hd[2]),
      mat('#efece0', 0.6),
    ],
  ]);
  const brim: Sdf = (x, y, z) => {
    const e = sEll([hd[0] - 0.014, cy - 0.034, hd[2] + 0.1], [0.092, 0.05, 0.115])(x, y, z);
    return Math.max(
      e,
      Math.abs(y - (cy - 0.018 - (z - hd[2] - 0.05) * 0.42 - ((x - hd[0] + 0.014) * 4) ** 2 * 0.12)) - 0.0065,
      hd[2] + 0.02 - z,
    );
  };
  skin(M, brim, [[hd[0], cy - 0.02, hd[2] + 0.12]], 0.18, 0.006, cap);
  return M;
}
export function course(): Mesh {
  const M = new Mesh();
  const R = rng(31);
  const tx = TEX.grass;
  const A: Mat = mat('#4c7028', 0.95, 0, tx);
  const B: Mat = mat('#5b8130', 0.95, 0, tx);
  const rough = mat('#3b5722', 0.95, 0, tx);
  // ティーグラウンド（刈り目の縞）
  const zf = -4.2;
  for (let i = 0; i < 40; i++) {
    const x = -9 + i * 0.45;
    M.slab(x, x + 0.45, -0.2, 0, zf, 4, i % 2 ? A : B);
  }
  M.slab(-200, 200, -0.6, -0.12, -400, zf + 0.02, rough);
  M.slab(-200, 200, -0.3, -0.16, zf - 0.4, 4, rough);
  // ティーマーカーと、球を載せる木のティー
  for (const x of [-1.55, 1.62]) M.ball([x, 0.045, -0.95], 0.055, mat('#d8402c', 0.2), 20);
  const bx = GOLF_BALL0[0];
  M.lathe(
    [bx, -0.02, 0],
    [0, 1, 0],
    [
      [0, 0.0035],
      [0.02, 0.0035],
      [0.03, 0.007],
      [0.033, 0.0095],
      [0.031, 0],
    ],
    mat('#e3c892', 0.6),
    16,
  );
  // フェアウェイ・バンカー・池・グリーン
  const ell = (x: number, z: number, a: number, b: number, y: number, m: Mat) =>
    M.at({ p: (v) => [x + v[0] * a, y + v[1], z + v[2] * b], n: (v) => v }, () =>
      M.lathe(
        [0, 0, 0],
        [0, 1, 0],
        [
          [-0.02, 1],
          [0, 0.985],
          [0, 0],
        ],
        m,
        48,
        true,
      ),
    );
  for (let i = 0; i < 26; i++) {
    const z = -14 - i * 5;
    M.slab(-16 - i * 0.2, 22 + i * 0.4, -0.13, -0.1, z - 5, z, i % 2 ? A : B);
  }
  ell(-13, -30, 7, 3.2, -0.09, mat('#d8c698', 0.9, 0, TEX.concrete));
  ell(15, -46, 9, 3.6, -0.09, mat('#d8c698', 0.9, 0, TEX.concrete));
  ell(4, -92, 13, 9, -0.06, mat('#6d9b3c', 0.95));
  M.cyl([5, 0, -92], [5, 3.4, -92], 0.07, mat('#f0efe8', 0.4), 0.07, 8);
  M.quad([5, 2.5, -92], [6.9, 2.75, -92], [6.9, 2.95, -92], [5, 3.4, -92], mat('#d5321f', 0.6));
  for (let i = 0; i < 74; i++) {
    const s = R() < 0.5 ? -1 : 1;
    const far = R();
    const z = -34 - 80 * far;
    tree(
      M,
      R,
      s * (17 + 10 * far + R() * 34) + 3,
      -0.12,
      z,
      6 + R() * 6,
      ['#38552a', '#45662f', '#30492a'][(R() * 3) | 0],
      560,
    );
  }
  for (let i = 0; i < 60; i++) tree(M, R, -110 + R() * 220, -0.12, -125 - R() * 25, 9 + R() * 6, '#3a5830', 200);
  const row = (k: number, dz: number): V3[] =>
    Array.from({ length: 60 }, (_, i) => {
      const x = -400 + i * 14;
      return [x, k * (24 + 9 * Math.sin(x * 0.012 + 1) + 5 * Math.sin(x * 0.037)), -300 - dz];
    });
  M.grid([row(0, 0), row(0.6, 16), row(1, 50)], mat('#6c8c84', 0.9), false, true);
  return M;
}
