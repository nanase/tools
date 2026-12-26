/** 道を渡る車と人・自転車の形。前が +x、z が上で、原点は中心の路面 */
import { TAU, type V3 } from './math';
import { type Col, GLASS, GLOW, METAL, Mesh } from './mesh';

export const CARS = ['#e8e9e6', '#b9bfc4', '#39434c', '#a83a2c', '#2d5f94', '#d8cdb4'];
export const WEAR = ['#a8402f', '#2f5f8f', '#6b5894', '#3b7650', '#b98a2a', '#4b5259', '#d8d4c8', '#7d3f58'];

export function car(col: Col, kind: 'car' | 'van' | 'bus' | 'taxi' = 'car'): Mesh {
  const m = new Mesh();
  const wheel = (x: number, y: number, r: number) => {
    m.rod([x, y - 0.1, r], [x, y + 0.1, r], r, '#16191b', 12, r, true);
    m.rod([x, y - 0.115, r], [x, y + 0.115, r], r * 0.55, '#8d9499', 10, r * 0.55, true);
  };
  if (kind === 'bus') {
    const L = 5.4,
      W = 1.24,
      H = 4.3;
    m.as(METAL, () => {
      m.box(-L, L, -W, W, 0.35, 1.25, col);
      m.box(-L, L, -W, W, 1.95, 2.55, col);
      m.box(-L, L, -W, W, 3.3, H, col, '#d9d9d4');
    });
    m.as(GLASS, () => {
      m.box(-L + 0.04, L - 0.03, -W + 0.03, W - 0.03, 1.25, 1.95, '#26323a');
      m.box(-L + 0.04, L - 0.03, -W + 0.03, W - 0.03, 2.55, 3.3, '#26323a');
    });
    for (const x of [-3.4, 3.5]) for (const y of [-1.12, 1.12]) wheel(x, y, 0.48);
    m.as(GLOW, () => {
      for (const y of [-0.85, 0.85]) {
        m.box(L, L + 0.03, y - 0.16, y + 0.16, 0.62, 0.82, '#fff3cf');
        m.box(-L - 0.03, -L, y - 0.14, y + 0.14, 0.7, 0.95, '#c2241a');
      }
    });
    return m;
  }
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
/** 人。step は足の開き（-1〜1）。動きは 3 通りの形を切り替えて見せる */
export function person(wear: Col, step: number, bike = false): Mesh {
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
    const f = step * s * 0.3;
    if (bike) {
      m.rod([-0.1, s * 0.09, 0.88], [0.2, s * 0.1, 0.66 + f * 0.3], 0.07, legs, 6);
      m.rod([0.2, s * 0.1, 0.66 + f * 0.3], [0.04 + f * 0.3, s * 0.1, 0.24 + f * 0.4], 0.055, legs, 6);
    } else {
      m.rod([0, s * 0.09, 0.84], [f * 0.5 + 0.03, s * 0.09, 0.44], 0.078, legs, 6, 0.062);
      m.rod([f * 0.5 + 0.03, s * 0.09, 0.44], [f, s * 0.09, 0.05], 0.06, legs, 6, 0.045);
      m.box(f - 0.06, f + 0.16, s * 0.09 - 0.045, s * 0.09 + 0.045, 0, 0.07, '#241f1c');
    }
  }
  const lean = bike ? 0.2 : 0.02;
  m.rod([bike ? -0.1 : 0, 0, 0.82 + top * 0.1], [lean, 0, 1.38], 0.145, wear, 8, 0.17);
  m.ball([lean, 0, 1.38], 0.17, wear, 8, 5, [0.9, 1.15, 0.5]);
  for (const s of [-1, 1]) {
    const f = -step * s * 0.22;
    m.rod([lean, s * 0.2, 1.36], [bike ? 0.37 : f, s * (bike ? 0.22 : 0.23), bike ? 1.05 : 0.84], 0.05, wear, 6, 0.04);
  }
  m.rod([lean, 0, 1.4], [lean, 0, 1.52], 0.055, skin, 6);
  m.ball([lean + 0.02, 0, 1.62], 0.115, skin, 8, 6, [1, 0.88, 1.12]);
  m.ball([lean - 0.015, 0, 1.655], 0.12, hair, 8, 6, [1, 0.92, 1]);
  return m;
}
