/** 道を渡る車・人・自転車と、「もしも」に出る人の形。前が +x、z が上で、原点は中心の路面 */
import { TAU, type V3 } from './math';
import { type Col, GLASS, GLOW, METAL, Mesh } from './mesh';

export const CARS = ['#e8e9e6', '#b9bfc4', '#39434c', '#a83a2c', '#2d5f94', '#d8cdb4'];
export const WEAR = ['#a8402f', '#2f5f8f', '#6b5894', '#3b7650', '#b98a2a', '#4b5259', '#d8d4c8', '#7d3f58'];

export function car(col: Col, kind: 'car' | 'van' | 'taxi' = 'car'): Mesh {
  const m = new Mesh();
  const wheel = (x: number, y: number, r: number) => {
    m.rod([x, y - 0.1, r], [x, y + 0.1, r], r, '#16191b', 12, r, true);
    m.rod([x, y - 0.115, r], [x, y + 0.115, r], r * 0.55, '#8d9499', 10, r * 0.55, true);
  };
  const van = kind === 'van',
    L = van ? 2.5 : 2.15,
    W = van ? 0.95 : 0.88,
    zb = van ? 0.95 : 0.84,
    zt = van ? 2.1 : kind === 'taxi' ? 1.66 : 1.45;
  m.as(METAL, () => {
    m.block(0.24, [-L + 0.06, L - 0.06, -W + 0.03, W - 0.03], 0.55, [-L, L, -W, W], col);
    m.block(0.55, [-L, L, -W, W], zb, [-L + 0.1, L - (van ? 0.12 : 0.3), -W + 0.05, W - 0.05], col);
    if (van)
      m.block(zb + 0.62, [-L + 0.14, L - 0.95, -W + 0.09, W - 0.09], zt, [-L + 0.2, L - 1.2, -W + 0.14, W - 0.14], col);
    else m.block(zt - 0.06, [-1.2, 0.28, -W + 0.22, W - 0.22], zt, [-1.12, 0.2, -W + 0.27, W - 0.27], col);
  });
  m.as(GLASS, () =>
    van
      ? m.block(
          zb,
          [-L + 0.1, L - 0.35, -W + 0.06, W - 0.06],
          zb + 0.62,
          [-L + 0.14, L - 0.95, -W + 0.09, W - 0.09],
          '#1f2a31',
        )
      : m.block(zb, [-1.75, 1.05, -W + 0.09, W - 0.09], zt - 0.06, [-1.2, 0.28, -W + 0.22, W - 0.22], '#1f2a31'),
  );
  for (const x of [-L * 0.6, L * 0.62]) for (const y of [-W + 0.08, W - 0.08]) wheel(x, y, 0.32);
  m.as(GLOW, () => {
    for (const y of [-W + 0.24, W - 0.24]) {
      m.box(L - 0.01, L + 0.025, y - 0.17, y + 0.17, 0.56, 0.7, '#fff3cf');
      m.box(-L - 0.025, -L + 0.01, y - 0.15, y + 0.15, 0.6, 0.76, '#b3211a');
    }
    if (kind === 'taxi') m.box(-0.2, 0.0, -0.22, 0.22, zt, zt + 0.14, '#ffb23a');
  });
  return m;
}
/** 「もしも」の人の形。push と rush は両手、ほかは右手だけを動かす */
export type Shape = 'press' | 'ready' | 'push' | 'hold' | 'rush' | 'talk';
/** 右手の肘・手首・手の位置 */
const ARM: Partial<Record<Shape, readonly [V3, V3, V3]>> = {
  hold: [
    [0.24, -0.16, 1.62],
    [0.36, -0.04, 1.92],
    [0.37, -0.02, 1.96],
  ],
  ready: [
    [0.1, -0.24, 1.1],
    [0.3, -0.1, 1.2],
    [0.32, -0.09, 1.2],
  ],
  press: [
    [0.22, -0.16, 1.16],
    [0.44, -0.02, 1.15],
    [0.46, -0.01, 1.15],
  ],
  talk: [
    [0.12, -0.25, 1.09],
    [0.35, -0.2, 1.27],
    [0.37, -0.2, 1.29],
  ],
};
/** 人。step は足の開き（-1〜1）。動きは 3 通りの形を切り替えて見せる */
export function person(wear: Col, step: number, bike = false, pose?: Shape): Mesh {
  const m = new Mesh(),
    skin = '#c79a78',
    legs = '#2f3942',
    hair = '#2e2620';
  const top = bike ? 0.35 : 0;
  if (bike) {
    for (const x of [-0.52, 0.52])
      for (let i = 0; i < 14; i++) {
        const p = (k: number): V3 => [x + 0.33 * Math.cos((k / 14) * TAU), 0, 0.34 + 0.33 * Math.sin((k / 14) * TAU)];
        m.rod(p(i), p(i + 1), 0.022, '#1b1e20', 5);
      }
    const f = '#5f7f8e';
    m.rod([-0.52, 0, 0.34], [-0.12, 0, 0.82], 0.022, f, 5);
    m.rod([-0.12, 0, 0.82], [0.42, 0, 0.86], 0.022, f, 5);
    m.rod([0.52, 0, 0.34], [0.4, 0, 1.0], 0.022, f, 5);
    m.rod([-0.52, 0, 0.34], [0, 0, 0.32], 0.022, f, 5);
    m.rod([0, 0, 0.32], [0.42, 0, 0.86], 0.022, f, 5);
    m.rod([0.38, -0.25, 1.02], [0.38, 0.25, 1.02], 0.02, '#22272a', 5);
  }
  for (const s of [-1, 1]) {
    const f = step * s * (pose === 'rush' ? 0.42 : 0.3);
    if (bike) {
      m.rod([-0.1, s * 0.09, 0.88], [0.2, s * 0.1, 0.66 + f * 0.3], 0.07, legs, 6);
      m.rod([0.2, s * 0.1, 0.66 + f * 0.3], [0.04 + f * 0.3, s * 0.1, 0.24 + f * 0.4], 0.055, legs, 6);
    } else {
      m.rod([0, s * 0.09, 0.84], [f * 0.5 + 0.03, s * 0.09, 0.44], 0.078, legs, 6, 0.062);
      m.rod([f * 0.5 + 0.03, s * 0.09, 0.44], [f, s * 0.09, 0.05], 0.06, legs, 6, 0.045);
      m.box(f - 0.06, f + 0.16, s * 0.09 - 0.045, s * 0.09 + 0.045, 0, 0.07, '#241f1c');
    }
  }
  const lean = bike ? 0.2 : pose === 'push' ? 0.2 : pose === 'rush' ? 0.15 : 0.02;
  m.rod([bike ? -0.1 : 0, 0, 0.82 + top * 0.1], [lean, 0, 1.38], 0.145, wear, 8, 0.17);
  m.ball([lean, 0, 1.38], 0.17, wear, 8, 5, [0.9, 1.15, 0.5]);
  for (const s of [-1, 1]) {
    const f = -step * s * 0.22;
    if (pose === 'push') {
      m.rod([lean, s * 0.2, 1.34], [0.36, s * 0.2, 1.12], 0.05, wear, 6, 0.045);
      m.rod([0.36, s * 0.2, 1.12], [0.53, s * 0.17, 0.98], 0.045, wear, 6, 0.035);
      m.ball([0.55, s * 0.17, 0.97], 0.045, skin, 6, 5);
      continue;
    }
    const arm = s < 0 && pose && ARM[pose];
    if (arm) {
      const [elbow, wrist, hand] = arm;
      m.rod([lean, -0.2, 1.36], elbow, 0.05, wear, 6, 0.045);
      m.rod(elbow, wrist, 0.045, wear, 6, 0.035);
      m.ball(hand, 0.043, skin, 6, 5);
      continue;
    }
    if (pose === 'rush') {
      const q = -step * s * 0.24;
      m.rod([lean, s * 0.2, 1.36], [lean - 0.04 + q, s * 0.25, 1.1], 0.05, wear, 6, 0.045);
      m.rod([lean - 0.04 + q, s * 0.25, 1.1], [lean + 0.2 + q, s * 0.2, 1.17], 0.045, wear, 6, 0.035);
      m.ball([lean + 0.22 + q, s * 0.2, 1.18], 0.042, skin, 6, 5);
      continue;
    }
    m.rod([lean, s * 0.2, 1.36], [bike ? 0.37 : f, s * (bike ? 0.22 : 0.23), bike ? 1.05 : 0.84], 0.05, wear, 6, 0.04);
    if (!bike) m.ball([f, s * 0.232, 0.8], 0.043, skin, 6, 5);
  }
  m.rod([lean, 0, 1.4], [lean, 0, 1.52], 0.055, skin, 6);
  m.ball([lean + 0.02, 0, 1.62], 0.115, skin, 8, 6, [1, 0.88, 1.12]);
  m.ball([lean - 0.015, 0, 1.655], 0.12, hair, 8, 6, [1, 0.92, 1]);
  return m;
}
/** 係員。ヘルメットと反射材を付ける */
export function staff(step: number, pose?: Shape): Mesh {
  const m = person('#e8a22c', step, false, pose),
    lean = pose === 'push' ? 0.2 : 0.02,
    x = (z: number): number => ((z - 0.82) / 0.56) * lean;
  m.ball([pose === 'push' ? 0.17 : 0.01, 0, 1.69], 0.145, '#f2f2ec', 10, 6, [1.1, 1, 0.75]);
  m.rod([x(1.06), 0, 1.06], [x(1.13), 0, 1.13], 0.165, '#f4f4e4', 12, 0.168, true);
  return m;
}
/** 運転していた人 */
export const driver = (step: number, pose?: Shape): Mesh => person('#2f5f8f', step, false, pose);
/** 汗のしずく。+x の側が丸く、反対がとがる */
export function drop(): Mesh {
  const m = new Mesh();
  m.as(GLOW, () => {
    m.ball([0, 0, 0], 1, '#2f8fd6', 12, 8);
    m.rod([-0.35, 0, 0], [-2.3, 0, 0], 0.93, '#2f8fd6', 12, 0.02);
    m.ball([0.25, -0.78, 0.3], 0.27, '#e6f5ff', 8, 5);
  });
  return m;
}
/** 車の四隅で点滅するハザードランプ */
export function hazard(): Mesh {
  const m = new Mesh();
  m.as(GLOW, () => {
    for (const x of [-2.18, 2.16])
      for (const y of [-0.72, 0.72]) m.box(x, x + 0.03, y - 0.09, y + 0.09, 0.62, 0.74, '#d9821c');
  });
  return m;
}
