/** 電車の場面。車両は x = 0〜20.5 を繰り返し、手前の側面が z = 0、レールの頭が y = 0 */

import { mulberry32 as rng } from '@lib/num/rng';
import { TRAIN } from '../motion';
import { type Mat, Mesh, mat, PANE, TEX, type V2, type V3 } from './mesh';
import { tree } from './tree';

const PAINT = {
  steel: mat('#d3d6d8', 0.42, 0.55, TEX.steel),
  ribs: mat('#cdd0d2', 0.42, 0.5, TEX.ribs),
  roof: mat('#8b9195', 0.6),
  band: mat('#1f9a4c', 0.3),
  frame: mat('#23282b', 0.5),
  door: mat('#dfe1e2', 0.36, 0.5, TEX.steel),
  under: [mat('#5a6064', 0.6), mat('#474c50', 0.6), mat('#6a6f72', 0.55), mat('#50565a', 0.6)],
  bogie: mat('#4b4f52', 0.6),
  spring: mat('#8b8f92', 0.4, 0.5),
  pan: mat('#5d6468', 0.45, 0.5),
  insul: mat('#8f4a2e', 0.25),
};
const W = 2.8;
const L0 = 0.22;
const L1 = 20.28;
const DOORS = [2.85, 7.7, 12.8, 17.65];
const DW = 1.3;

/** 車体（車輪と、車輪の手前の台車の枠を除く） */
export function trainCar(atlas: readonly number[]): Mesh {
  const c = PAINT;
  const M = new Mesh();
  // 屋根: 肩を丸めた断面を x の向きへのばす
  const sec: V2[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    sec.push([-0.34 + 0.34 * Math.cos(a), 3.34 + 0.34 * Math.sin(a)]);
  }
  for (let i = 1; i <= 8; i++) sec.push([-0.34 - (i / 8) * (W - 0.68), 3.68 + 0.12 * Math.sin((Math.PI * i) / 8)]);
  for (let i = 1; i <= 10; i++) {
    const a = Math.PI / 2 + (i / 10) * (Math.PI / 2);
    sec.push([-W + 0.34 + 0.34 * Math.cos(a), 3.34 + 0.34 * Math.sin(a)]);
  }
  const roofG = [L0, L1].map((x) => sec.map(([z, y]) => [x, y, z] as V3));
  M.grid(roofG, (_, j) => (j < 3 ? c.steel : c.roof), false, true);
  for (const [x, s] of [
    [L1, 1],
    [L0, -1],
  ])
    for (let j = 1; j < sec.length - 1; j++) {
      const P = [0, j, j + 1].map((k) => [x, sec[k][1], sec[k][0]] as V3);
      if (s > 0) M.tri(P[0], P[2], P[1], c.steel);
      else M.tri(P[0], P[1], P[2], c.steel);
    }
  // 妻面・床・奥の側面
  // 車内: 向かいの窓から外の明かりが見え、手前に座席と手すり・つり革
  const wall = mat('#b9b6ab', 0.6);
  M.slab(L0, L1, 1.12, 1.2, -W, -0.06, c.under[1]);
  M.slab(L0, L1, 1.2, 3.36, -W, -W + 0.05, wall);
  M.slab(L0, L1, 3.26, 3.36, -W, -0.06, wall);
  for (const x of [L0, L1]) M.slab(x - 0.02, x + 0.02, 1.12, 3.36, -W, -0.06, c.steel);
  for (const z of [-1.95, -0.85])
    M.slab(L0 + 0.3, L1 - 0.3, 3.22, 3.255, z - 0.09, z + 0.09, mat('#e9eef0', 0.5, 0, TEX.glow));
  const out = mat('#8fa9ba', 0.5, 0, TEX.glow);
  let q0 = L0 + 0.4;
  for (const d of [...DOORS, L1 + 0.4]) {
    const q1 = Math.min(L1 - 0.4, d - DW / 2 - 0.2);
    if (q1 - q0 > 0.5) M.slab(q0, q1, 1.95, 2.95, -W + 0.05, -W + 0.06, out);
    if (d < L1) {
      for (const e of [-0.33, 0.33]) M.slab(d + e - 0.2, d + e + 0.2, 1.95, 2.8, -W + 0.05, -W + 0.06, out);
      for (const e of [-DW / 2 - 0.05, DW / 2 + 0.05])
        for (const z of [-0.55, -2.2])
          M.cyl([d + e, 1.2, z], [d + e, 3.3, z], 0.018, mat('#d8dadb', 0.2, 0.8), 0.018, 8);
    }
    if (q1 - q0 > 0.5) {
      for (let x = q0 + 1; x < q1 - 0.5; x += 1.05) M.slab(x - 0.03, x + 0.03, 1.95, 2.95, -W + 0.05, -W + 0.08, wall);
      M.slab(q0, q1, 1.55, 2.12, -W + 0.1, -W + 0.25, mat('#8c2f3a', 0.8), 0.04);
      M.slab(q0, q1, 1.55, 2.1, -0.24, -0.1, mat('#8c2f3a', 0.8), 0.04);
      for (let x = q0 + 0.2; x < q1; x += 0.36)
        for (const z of [-0.75]) {
          M.cyl([x, 2.78, z], [x, 3.1, z], 0.012, mat('#dcdcd6', 0.6), 0.012, 6);
          M.tube(
            Array.from(
              { length: 15 },
              (_, i) => [x + 0.055 * Math.cos((i / 14) * 6.2832), 2.73 + 0.055 * Math.sin((i / 14) * 6.2832), z] as V3,
            ),
            0.01,
            mat('#eceae2', 0.5),
            6,
          );
        }
    }
    q0 = d + DW / 2 + 0.2;
  }
  M.slab(L1, L1 + 0.02, 1.5, 3.2, -W * 0.66, -W * 0.34, c.frame);
  // ほろと連結器
  const bel = mat('#33383b', 0.7);
  for (let k = 0; k < 5; k++) {
    M.slab(-0.02 + k * 0.05, 0.015 + k * 0.05, 1.25, 3.25, -1.95, -0.85, bel);
    M.slab(L1 + k * 0.05, L1 + 0.035 + k * 0.05, 1.25, 3.25, -1.95, -0.85, bel);
  }
  M.slab(-0.1, 0.3, 0.76, 0.96, -1.55, -1.25, c.bogie, 0.02);
  M.slab(L1 - 0.1, 20.6, 0.76, 0.96, -1.55, -1.25, c.bogie, 0.02);
  // 手前の側面: 下の波板・色の線・窓の下・窓の上・柱
  M.slab(L0, L1, 1.12, 1.2, -0.07, 0.004, c.steel, 0.008);
  const winY0 = 2.02;
  const winY1 = 3.0;
  const segs: [number, number][] = [];
  let x0 = L0;
  for (const d of DOORS) {
    segs.push([x0, d - DW / 2]);
    x0 = d + DW / 2;
  }
  segs.push([x0, L1]);
  for (const [a, b] of segs) {
    M.slab(a, b, 1.2, 1.8, -0.07, 0, c.ribs, 0.006);
    M.slab(a, b, 1.8, winY0, -0.07, 0, c.steel, 0.006);
    M.slab(a, b, 1.855, 1.985, -0.02, 0.006, c.band);
    M.slab(a, b, winY1, 3.36, -0.07, 0, c.steel, 0.006);
    // 窓
    const m = 0.24;
    const wa = a + (a === L0 ? 0.42 : m);
    const wb = b - (b === L1 ? 0.42 : m);
    const n = wb - wa > 2.6 ? 3 : wb - wa > 1.5 ? 2 : 1;
    const g = 0.12;
    const w = (wb - wa - g * (n - 1)) / n;
    M.slab(a, wa, winY0, winY1, -0.07, 0, c.steel, 0.006);
    M.slab(wb, b, winY0, winY1, -0.07, 0, c.steel, 0.006);
    for (let k = 0; k < n; k++) {
      const p = wa + k * (w + g);
      M.slab(p, p + w, winY0, winY1, -0.05, -0.045, PANE);
      if (k) M.slab(p - g, p, winY0, winY1, -0.07, 0, c.steel, 0.006);
      // 窓のゴム
      for (const q of [p, p + w]) M.slab(q - 0.014, q + 0.014, winY0, winY1, -0.05, 0.004, c.frame);
      for (const q of [winY0, winY1]) M.slab(p, p + w, q - 0.014, q + 0.014, -0.05, 0.004, c.frame);
      M.slab(p, p + w, winY1 - 0.3, winY1 - 0.285, -0.05, -0.03, c.frame);
    }
  }
  M.slab(L0, L1, 3.09, 3.16, -0.02, 0.006, c.band);
  // 雨どい
  M.slab(L0, L1, 3.35, 3.385, -0.02, 0.03, c.steel, 0.008);
  // ドア（少し奥まる）
  for (const d of DOORS) {
    const a = d - DW / 2;
    const b = d + DW / 2;

    M.slab(a, b, 3.12, 3.36, -0.07, 0, c.steel, 0.006);
    M.slab(a - 0.05, b + 0.05, 3.1, 3.16, -0.02, 0.03, mat('#d0a92c', 0.4));
    M.slab(a - 0.06, b + 0.06, 1.09, 1.14, -0.05, 0.05, c.frame);
    for (const s of [0, 1]) {
      const p0 = s ? d + 0.012 : a + 0.02;
      const p1 = s ? b - 0.02 : d - 0.012;
      const wx0 = p0 + (s ? 0.1 : 0.15);
      const wx1 = p1 - (s ? 0.15 : 0.1);
      M.slab(p0, p1, 1.16, 2.1, -0.06, -0.022, c.door, 0.01);
      M.slab(p0, p1, 2.88, 3.08, -0.06, -0.022, c.door, 0.01);
      M.slab(p0, wx0, 2.1, 2.88, -0.06, -0.022, c.door, 0.01);
      M.slab(wx1, p1, 2.1, 2.88, -0.06, -0.022, c.door, 0.01);
      M.slab(wx0, wx1, 2.1, 2.88, -0.046, -0.042, PANE);
      for (const q of [wx0, wx1]) M.slab(q - 0.01, q + 0.01, 2.1, 2.88, -0.05, -0.016, c.frame);
      for (const q of [2.1, 2.88]) M.slab(wx0, wx1, q - 0.01, q + 0.01, -0.05, -0.016, c.frame);
      M.slab(p0 + 0.02, p1 - 0.02, 1.86, 1.98, -0.03, -0.018, c.band);
    }
  }
  // 車両の番号
  M.decal([5.0, 1.62, 0.006], [5.43, 1.62, 0.006], [5.43, 1.8, 0.006], [5.0, 1.8, 0.006], atlas);
  // 床下の機器
  const box: [number, number, number, number, number][] = [
    [5.0, 6.2, 0.5, 0, 0],
    [6.45, 8.8, 0.42, 1, 1],
    [9.05, 9.75, 0.62, 2, 0],
    [9.95, 11.6, 0.46, 3, 1],
    [11.85, 13.3, 0.4, 0, 1],
    [13.5, 15.2, 0.55, 2, 0],
  ];
  for (const [a, b, lo, k, lv] of box) {
    M.slab(a, b, lo, 1.08, -2.4, -0.22, c.under[k], 0.035);
    if (lv)
      for (let x = a + 0.12; x < b - 0.2; x += 0.42)
        M.slab(x, x + 0.34, lo + 0.1, 0.98, -0.23, -0.2, { ...c.under[k], tex: TEX.louver });
    else M.slab(a + 0.1, b - 0.1, lo + 0.1, 0.98, -0.23, -0.205, c.under[(k + 1) % 4], 0.012);
    for (const x of [a + 0.06, b - 0.06]) M.slab(x - 0.025, x + 0.025, 0.95, 1.14, -0.3, -0.21, c.bogie);
  }
  M.cyl([9.05, 0.72, -0.2], [9.75, 0.72, -0.2], 0.13, c.under[2], 0.13, 18);
  M.cyl([5, 1.04, -0.19], [15.2, 1.04, -0.19], 0.018, c.spring, 0.018, 8);
  M.slab(L0, L1, 1.0, 1.13, -2.5, -0.3, c.under[1]);
  for (const bc of [3.35, 17.15]) {
    // 空気ばね
    M.lathe(
      [bc, 0.76, -0.55],
      [0, 1, 0],
      [
        [0, 0.2],
        [0.03, 0.27],
        [0.08, 0.29],
        [0.13, 0.27],
        [0.16, 0.22],
        [0.19, 0.27],
        [0.24, 0.29],
        [0.29, 0.26],
        [0.31, 0.2],
      ],
      c.under[1],
      26,
    );
    // ヨーダンパ
    M.cyl([bc - 0.9, 0.93, -0.4], [bc + 0.3, 0.93, -0.4], 0.035, c.spring, 0.035, 10);
    M.cyl([bc + 0.3, 0.93, -0.4], [bc + 0.8, 0.93, -0.4], 0.02, c.door, 0.02, 10);
  }
  // 屋根の上: 冷房・パンタグラフ
  M.slab(8.3, 12.0, 3.72, 4.12, -2.15, -0.65, mat('#b4b9bc', 0.5), 0.08);
  for (const x of [9.2, 11.1]) {
    M.cyl([x, 4.1, -1.4], [x, 4.15, -1.4], 0.52, c.under[1], 0.5, 32);
    for (let r = 0.12; r < 0.5; r += 0.09)
      M.lathe(
        [x, 4.15, -1.4],
        [0, 1, 0],
        [
          [0, r],
          [0.012, r],
          [0.012, r + 0.03],
          [0, r + 0.03],
        ],
        c.spring,
        32,
        true,
      );
  }
  for (let x = 8.5; x < 11.9; x += 0.1) M.slab(x, x + 0.045, 3.8, 4.03, -0.66, -0.64, c.under[1]);
  M.slab(2.4, 3.6, 3.74, 3.86, -2.0, -0.8, c.roof, 0.03);
  M.slab(5.3, 6.4, 3.74, 3.86, -2.0, -0.8, c.roof, 0.03);
  const py = 4.02;
  // 架線の絵は遠近つきで焼くので、その高さに集電の板を合わせる
  const dy = -0.27;
  const el = 4.62 + dy * 0.6;
  for (const x of [13.3, 14.9])
    for (const z of [-2.0, -0.8]) {
      M.lathe(
        [x, 3.72, z],
        [0, 1, 0],
        [
          [0, 0.04],
          [0.04, 0.09],
          [0.08, 0.05],
          [0.12, 0.09],
          [0.16, 0.05],
          [0.2, 0.09],
          [0.24, 0.05],
          [0.28, 0.04],
        ],
        c.insul,
        14,
        true,
      );
    }
  for (const z of [-2.0, -0.8]) M.slab(13.1, 15.1, py - 0.03, py + 0.04, z - 0.035, z + 0.035, c.pan, 0.01);
  for (const x of [13.3, 14.9]) M.slab(x - 0.035, x + 0.035, py - 0.03, py + 0.04, -2.0, -0.8, c.pan, 0.01);
  M.cyl([13.4, py + 0.06, -1.4], [14.9, el, -1.4], 0.05, c.pan, 0.04, 12);
  M.cyl([13.7, py + 0.05, -1.4], [14.82, el - 0.1, -1.4], 0.018, c.pan, 0.018, 8);
  for (const s of [-1, 1])
    M.cyl([14.9, el, -1.4 + s * 0.05], [14.05, 5.04 + dy, -1.4 + s * 0.34], 0.026, c.pan, 0.022, 10);
  for (const x of [13.92, 14.18]) {
    M.slab(x - 0.03, x + 0.03, 5.05 + dy, 5.09 + dy, -1.9, -0.9, mat('#3b4043', 0.5), 0.01);
    M.tube(
      [
        [x, 5.08 + dy, -0.92],
        [x, 5.06 + dy, -0.78],
        [x, 4.96 + dy, -0.66],
      ],
      0.016,
      c.pan,
      8,
    );
  }
  M.slab(13.9, 14.2, 5.0 + dy, 5.03 + dy, -1.75, -1.05, c.pan);
  return M;
}
/** 車輪の手前に来る台車の枠・軸箱・ばね */
export function bogies(): Mesh {
  const c = PAINT;
  const M = new Mesh();
  for (const bc of [3.35, 17.15]) {
    M.prism(
      [
        [bc - 1.5, 0.66],
        [bc - 0.55, 0.62],
        [bc - 0.4, 0.48],
        [bc + 0.4, 0.48],
        [bc + 0.55, 0.62],
        [bc + 1.5, 0.66],
        [bc + 1.5, 0.82],
        [bc + 0.6, 0.86],
        [bc + 0.45, 0.76],
        [bc - 0.45, 0.76],
        [bc - 0.6, 0.86],
        [bc - 1.5, 0.82],
      ],
      -0.62,
      -0.42,
      c.bogie,
      c.bogie,
      0.025,
    );
    for (const s of [-1, 1]) {
      const x = bc + s * 1.05;
      M.slab(x - 0.17, x + 0.17, 0.3, 0.58, -0.62, -0.42, c.bogie, 0.05);
      M.cyl([x, TRAIN.wy, -0.45], [x, TRAIN.wy, -0.385], 0.11, c.spring, 0.1, 22);
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        M.cyl(
          [x + 0.075 * Math.cos(a), TRAIN.wy + 0.075 * Math.sin(a), -0.39],
          [x + 0.075 * Math.cos(a), TRAIN.wy + 0.075 * Math.sin(a), -0.375],
          0.014,
          c.bogie,
          0.012,
          6,
        );
      }
      for (const d of [-0.27, 0.27]) {
        M.tube(
          Array.from({ length: 46 }, (_, i) => {
            const a = i * 0.55;
            return [x + d + 0.055 * Math.cos(a), 0.4 + (i / 45) * 0.26, -0.5 + 0.055 * Math.sin(a)] as V3;
          }),
          0.014,
          c.spring,
          6,
        );
        M.slab(x + d - 0.09, x + d + 0.09, 0.36, 0.4, -0.6, -0.42, c.bogie);
      }
    }
  }
  return M;
}
/** 車輪（中心が原点、手前の面が z = 0）。回っているのが分かるよう、板の穴と白いマークを付ける */
export function trainWheel(): Mesh {
  const M = new Mesh();
  const tread = mat('#aeb2b5', 0.35, 0.6);
  const web = mat('#75594a', 0.7);
  M.lathe(
    [0, 0, -0.1],
    [0, 0, 1],
    [
      [0.1, 0.36],
      [0.1, 0.42],
      [0.06, 0.4335],
      [0.0, 0.438],
    ],
    tread,
    64,
  );
  M.lathe(
    [0, 0, -0.1],
    [0, 0, 1],
    [
      [0.1, 0.365],
      [0.075, 0.345],
      [0.05, 0.3],
      [0.045, 0.22],
      [0.07, 0.16],
      [0.12, 0.13],
      [0.13, 0.1],
      [0.13, 0],
    ],
    web,
    64,
  );
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 + 0.5;
    M.cyl(
      [0.24 * Math.cos(a), 0.24 * Math.sin(a), -0.09],
      [0.24 * Math.cos(a), 0.24 * Math.sin(a), -0.05],
      0.036,
      mat('#0f0f10', 0.9),
      0.036,
      14,
    );
  }
  M.slab(0.27, 0.42, -0.022, 0.022, -0.06, 0.012, mat('#f2efe4', 0.6));
  return M;
}
/** 線路の道床に並ぶ石 */
function ballast(
  M: Mesh,
  R: () => number,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  n: number,
  pal: Mat[],
): void {
  for (let i = 0; i < n; i++) {
    const x = x0 + R() * (x1 - x0);
    const z = z0 + R() * (z1 - z0);
    const edge = Math.min(1, Math.min(z - z0, z1 - z) / 0.7);
    const y = -0.3 - 0.4 * (1 - edge) + R() * 0.05;
    const s = 0.035 + R() * 0.035;
    const m = pal[(R() * pal.length) | 0];
    const p: V3[] = [];
    const t = R() * 7;
    for (let k = 0; k < 4; k++) {
      const a = t + (k * Math.PI) / 2 + R() * 0.6;
      p.push([
        x + s * Math.cos(a) * (0.8 + R() * 0.5),
        y + (R() - 0.5) * s * 0.7,
        z + s * Math.sin(a) * (0.8 + R() * 0.5),
      ]);
    }
    const top: V3 = [x + (R() - 0.5) * s * 0.6, y + s * (0.6 + R() * 0.5), z + (R() - 0.5) * s * 0.6];
    for (let k = 0; k < 4; k++) M.tri(top, p[(k + 1) % 4], p[k], m);
  }
}
function track(M: Mesh, R: () => number, z: number, x0: number, x1: number, n: number): void {
  const pal = ['#7c776e', '#8f897e', '#69645c', '#9d978b', '#575249'].map((c) => mat(c, 0.9));
  const bed = mat('#4d4943', 0.95);
  M.at({ p: (v) => [v[0], v[1], v[2]], n: (v) => v }, () => {
    const g = [x0, x1].map(
      (x) =>
        [
          [x, -0.78, z + 2.3],
          [x, -0.34, z + 1.55],
          [x, -0.34, z - 1.55],
          [x, -0.78, z - 2.3],
        ] as V3[],
    );
    for (let j = 0; j < 3; j++) M.quad(g[0][j], g[1][j], g[1][j + 1], g[0][j + 1], bed);
  });
  ballast(M, R, x0, x1, z - 2.25, z + 2.25, n, pal);
  const con = mat('#b2aea5', 0.85, 0, TEX.concrete);
  for (let x = Math.ceil(x0 / 0.62) * 0.62; x < x1; x += 0.62)
    M.slab(x - 0.13, x + 0.13, -0.36, -0.17, z - 1.15, z + 1.15, con, 0.03);
  const side = mat('#5f4a3c', 0.75);
  const head = mat('#e2e5e7', 0.18, 1);
  for (const s of [-1, 1]) {
    const c = z + s * 0.565;
    M.slab(x0, x1, -0.17, -0.15, c - 0.065, c + 0.065, side);
    M.slab(x0, x1, -0.15, -0.045, c - 0.01, c + 0.01, side);
    M.slab(x0, x1, -0.045, -0.004, c - 0.034, c + 0.034, side, 0.008);
    M.slab(x0, x1, -0.005, 0, c - 0.03, c + 0.03, head);
    for (let x = Math.ceil(x0 / 0.62) * 0.62; x < x1; x += 0.62)
      M.slab(x - 0.05, x + 0.05, -0.17, -0.12, c - 0.11, c + 0.11, side, 0.02);
  }
}
/** 切妻や陸屋根の家。手前の面が z */
function house(M: Mesh, R: () => number, x: number, y: number, z: number, w: number, h: number, d: number): void {
  const walls = ['#c9bfa9', '#b3aea3', '#bfa587', '#cfcbc0', '#98a3a6', '#a98a6c'];
  const roofs = ['#4a3c37', '#35414c', '#5f372c', '#333c3b'];
  const wall = mat(walls[(R() * walls.length) | 0], 0.85, 0, TEX.concrete);
  const roof = mat(roofs[(R() * roofs.length) | 0], 0.6, 0, TEX.louver);
  const fr = mat('#e9e9e4', 0.5);
  const gl = mat('#1b2a33', 0.08);
  M.slab(x, x + w, y, y + h, z - d, z, wall);
  if (R() < 0.7) {
    const o = 0.35;
    const t = h + 0.28 * d;
    const zc = z - d / 2;
    // 棟が線路と平行
    M.quad(
      [x - o, y + h - 0.12, z + o],
      [x + w + o, y + h - 0.12, z + o],
      [x + w + o, y + t, zc],
      [x - o, y + t, zc],
      roof,
    );
    M.quad(
      [x + w + o, y + h - 0.12, z - d - o],
      [x - o, y + h - 0.12, z - d - o],
      [x - o, y + t, zc],
      [x + w + o, y + t, zc],
      roof,
    );
    M.slab(x - o, x + w + o, y + h - 0.2, y + h - 0.1, z + o - 0.05, z + o + 0.03, fr);
    for (const e of [x, x + w]) M.tri([e, y + h, z], [e, y + h, z - d], [e, y + t - 0.1, zc], wall);
  } else {
    M.slab(x - 0.08, x + w + 0.08, y + h, y + h + 0.35, z - d - 0.08, z + 0.08, wall);
  }
  for (let fy = 0.75; fy + 1.3 < h; fy += 2.7) {
    const n = Math.max(1, Math.floor(w / 2.1));
    for (let k = 0; k < n; k++) {
      const cx = x + (w * (k + 0.5)) / n;
      const ww = 0.95 + R() * 0.5;
      const hh = 1.05;
      M.slab(cx - ww / 2 - 0.05, cx + ww / 2 + 0.05, y + fy - 0.05, y + fy + hh + 0.05, z, z + 0.06, fr);
      M.slab(cx - ww / 2, cx + ww / 2, y + fy, y + fy + hh, z, z + 0.07, gl);
      M.slab(cx - 0.025, cx + 0.025, y + fy, y + fy + hh, z, z + 0.09, fr);
      if (R() < 0.35 && fy > 1) {
        const bal = mat('#efeee8', 0.6);
        M.slab(cx - ww / 2 - 0.25, cx + ww / 2 + 0.25, y + fy - 0.35, y + fy + 0.45, z + 0.75, z + 0.82, bal);
        M.slab(cx - ww / 2 - 0.25, cx + ww / 2 + 0.25, y + fy - 0.42, y + fy - 0.33, z, z + 0.82, bal);
      }
    }
  }
}
export function trainGround(): Mesh {
  const M = new Mesh();
  const R = rng(11);
  const X0 = -13;
  const X1 = 13;
  const grass = mat('#4a6129', 0.95, 0, TEX.grass);
  track(M, R, -1.4, X0, X1, 30000);
  M.slab(-40, 40, 0.5, 3.6, -2.8, 0, mat('#000', 1, 0, TEX.ghost));
  // 手前: ケーブルのふたと草
  const con = mat('#bab6ac', 0.85, 0, TEX.concrete);
  for (let x = X0; x < X1; x += 0.6) M.slab(x + 0.008, x + 0.592, -0.9, -0.68, 0.95, 1.4, con, 0.012);
  M.slab(X0, X1, -1.0, -0.76, 1.38, 30, grass);
  M.slab(X0 * 3, X1 * 3, -1.0, -0.79, -60, 1.0, grass);
  // 向こう側の線路と柵
  track(M, R, -5.6, X0 * 1.6, X1 * 1.6, 9000);
  const post = mat('#8b9196', 0.5, 0.3);
  const fz = -8.6;
  const FX = 24;
  for (let x = -FX; x < FX; x += 2) M.slab(x - 0.035, x + 0.035, -0.8, 0.9, fz - 0.035, fz + 0.035, post);
  for (const y of [-0.55, 0.15, 0.85]) M.slab(-FX, FX, y - 0.02, y + 0.02, fz - 0.02, fz + 0.02, post);
  for (let x = -FX; x < FX; x += 0.14) M.slab(x - 0.007, x + 0.007, -0.7, 0.85, fz - 0.007, fz + 0.007, post);
  // 道と家並み
  const road = mat('#5c5e60', 0.85, 0, TEX.asphalt);
  M.slab(X0 * 3, X1 * 3, -0.9, -0.77, -13.6, -9.4, road);
  M.slab(X0 * 3, X1 * 3, -0.9, -0.75, -9.9, -9.78, mat('#e4e2da', 0.7));
  for (const [z0, h0, hr] of [
    [-15, 5.2, 3.2],
    [-27, 6, 7],
    [-46, 8, 10],
  ] as const) {
    const span = 22 + Math.abs(z0) * 1.1;
    for (let x = -span; x < span; ) {
      const w = 5.5 + R() * 4.5;
      if (R() < 0.8) house(M, R, x, -0.8, z0 - R() * 2, w, h0 + R() * hr, 7);
      else tree(M, R, x + w / 2, -0.8, z0 - 2, 5.5 + R() * 2.5, '#456330', 1500);
      if (R() < 0.45) tree(M, R, x + w + 0.7, -0.8, z0 + 0.6, 3 + R() * 2.4, '#4c6b34', 1100);
      x += w + 1 + R() * 1.6;
    }
  }
  for (let i = 0; i < 60; i++) tree(M, R, -90 + R() * 180, -0.8, -62 - R() * 24, 7 + R() * 5, '#3f5c2c', 700);
  return M;
}
/** 手前の電柱と架線 */
export function trainFront(atlas: readonly number[]): Mesh {
  const M = new Mesh();
  const px = 6.6;
  const pz = 1.9;
  const wz = -1.4;
  const X = 14;
  const wire = mat('#24282b', 0.5, 0.3);
  const arm = mat('#7d868b', 0.4, 0.4);
  const ins = mat('#8f4a2e', 0.2);
  const post = mat('#c4c1b8', 0.8, 0, TEX.concrete);
  M.cyl([px, -1.2, pz], [px, 10.5, pz], 0.19, post, 0.155, 30);
  M.slab(px - 0.36, px + 0.36, -1.2, -0.62, pz - 0.36, pz + 0.36, post, 0.03);
  // 腕（線路の上へのびる）
  M.cyl([px, 6.5, pz], [px, 6.2, wz - 0.12], 0.035, arm, 0.035, 10);
  M.cyl([px, 5.35, pz], [px, 6.2, wz + 0.1], 0.028, arm, 0.028, 10);
  // 架線を横から支える腕
  M.cyl([px, 5.98, wz + 0.9], [px, 5.5, wz + 0.9], 0.02, arm, 0.02, 8);
  M.cyl([px, 5.52, wz + 0.95], [px, 5.14, wz], 0.018, arm, 0.018, 8);
  M.cyl([px, 6.18, wz], [px, 6.1, wz], 0.03, arm, 0.03, 8);
  for (const [y0, y1] of [
    [6.5, 6.43],
    [5.35, 5.52],
  ])
    for (let k = 0; k < 4; k++) {
      const z = pz - 0.32 - k * 0.1;
      const y = y0 + ((y1 - y0) * (0.32 + k * 0.1)) / 0.7;
      M.cyl([px, y, z], [px, y, z - 0.05], 0.085, ins, 0.045, 14);
    }
  for (const y of [6.55, 5.35])
    M.lathe(
      [px, y - 0.06, pz],
      [0, 1, 0],
      [
        [0, 0.2],
        [0.12, 0.2],
      ],
      arm,
      24,
    );
  const msg = (x: number) => 6.12 - 0.0042 * ((((x - px + 25) % 50) + 50) % 50 < 0 ? 0 : (x - px) * (x - px)) * 0.35;
  const cur = (f: (x: number) => number, z: number, r: number) =>
    M.tube(
      Array.from({ length: 41 }, (_, i) => {
        const x = -X + (i / 40) * 2 * X;
        return [x, f(x), z] as V3;
      }),
      r,
      wire,
      6,
    );
  cur(msg, wz, 0.012);
  cur(() => 5.12, wz, 0.013);
  for (let x = -12.5; x < 14; x += 5) M.cyl([x, 5.12, wz], [x, msg(x), wz], 0.007, wire, 0.007, 5);
  // き電線
  M.slab(px - 0.06, px + 0.06, 7.75, 7.87, pz - 1.1, pz + 0.3, arm, 0.01);
  for (let k = 0; k < 4; k++)
    M.cyl([px, 7.72 - k * 0.075, pz - 0.95], [px, 7.68 - k * 0.075, pz - 0.95], 0.09, ins, 0.05, 14);
  cur((x) => 7.4 - 0.0012 * (x - px) ** 2, pz - 0.95, 0.017);
  // 番号のプレート
  M.slab(px - 0.16, px + 0.16, 1.25, 1.75, pz + 0.17, pz + 0.2, mat('#f3f2ec', 0.5), 0.01);
  M.decal(
    [px - 0.13, 1.36, pz + 0.202],
    [px + 0.13, 1.36, pz + 0.202],
    [px + 0.13, 1.62, pz + 0.202],
    [px - 0.13, 1.62, pz + 0.202],
    atlas,
  );
  return M;
}
