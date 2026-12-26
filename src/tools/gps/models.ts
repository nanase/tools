/** 衛星と人の形 */
import { add, CELL, cross, FLAT, FOIL, GLOW, Mesh, mul, type V3 } from './mesh';

/** 衛星。−y がアンテナの面（地球の側）、x が太陽電池の並ぶ向き。長さはメートル */
export function satellite(): Mesh {
  const m = new Mesh();
  m.use({ m: FOIL, c: [0.95, 0.68, 0.3] }).box([0, 0, 0], [1.05, 1.0, 0.95], undefined, 0.5);
  m.use({ m: FLAT, c: [0.8, 0.8, 0.78] }).box([0, -1.08, 0], [1.2, 0.08, 1.1], undefined, 0.6);
  m.box([0, 1.05, 0], [0.8, 0.06, 0.75], undefined, 0.6);
  /* 地球を向くアンテナ */
  for (let k = 0; k < 12; k++) {
    const a = (k / (k < 4 ? 4 : 8)) * 2 * Math.PI,
      r = k < 4 ? 0.3 : 0.78;
    m.use({ m: FLAT, c: [0.86, 0.86, 0.84] }).rod(
      [r * Math.cos(a), -1.15, r * Math.sin(a)],
      [r * Math.cos(a), -1.85, r * Math.sin(a)],
      0.13,
      0.05,
      10,
    );
  }
  m.use({ m: FLAT, c: [0.7, 0.7, 0.7] })
    .rod([0.7, 1.1, 0.4], [0.7, 1.7, 0.4], 0.05, 0.05, 8)
    .ball([0.7, 1.8, 0.4], 0.14, 14, 8);
  /* 太陽電池 */
  const T: V3 = [0, 0.8, 0.6],
    N = cross([1, 0, 0], T);
  for (const s of [-1, 1]) {
    m.use({ m: FLAT, c: [0.55, 0.56, 0.58] }).rod([s * 1.05, 0, 0], [s * 2.0, 0, 0], 0.07, 0.07, 8);
    for (let k = 0; k < 3; k++) {
      const x = s * (3.05 + k * 2.16);
      m.use({ m: FLAT, c: [0.62, 0.63, 0.65] }).box([x, 0, 0], [1.04, 1.16, 0.035], [[1, 0, 0], T, N], 3);
      for (const f of [-1, 1]) {
        const o = add([x, 0, 0], mul(N, f * 0.05));
        m.use({ m: CELL, c: f > 0 ? [0.05, 0.1, 0.27] : [0.32, 0.31, 0.29] }).patch(
          add(o, add([-f * 0.99, 0, 0], mul(T, -1.11))),
          [f * 1.98, 0, 0],
          mul(T, 2.22),
          3,
        );
      }
    }
  }
  return m;
}

export const PHONE: V3 = [0.17, 1.27, -0.42];
/** 人。−z を向いて立ち、右手の電話を見ている。体・左足・右足に分ける */
export function person(): { body: Mesh; leg: Mesh } {
  const body = new Mesh(),
    coat: V3 = [0.2, 0.26, 0.34],
    skin: V3 = [0.62, 0.42, 0.31],
    lathe = (c: V3, p: [number, number][], flat: number): void => {
      const s = body.v.length;
      body.lathe(c, p, 22);
      for (let k = s; k < body.v.length; k += 12) {
        body.v[k + 2] = c[2] + (body.v[k + 2] - c[2]) * flat;
        const l = Math.hypot(body.v[k + 3], body.v[k + 4], body.v[k + 5] / flat) || 1;
        body.v[k + 3] /= l;
        body.v[k + 4] /= l;
        body.v[k + 5] /= flat * l;
      }
    };
  body.use({ m: FLAT, c: coat });
  lathe(
    [0, 0, 0],
    [
      [0, 0.72],
      [0.215, 0.72],
      [0.222, 0.8],
      [0.195, 1.02],
      [0.21, 1.2],
      [0.225, 1.33],
      [0.19, 1.42],
      [0.09, 1.475],
      [0.062, 1.5],
    ],
    0.6,
  );
  body.use({ m: FLAT, c: skin }).rod([0, 1.44, 0], [0, 1.56, -0.015], 0.055, 0.052, 14);
  lathe(
    [0, 1.645, -0.035],
    [
      [0, -0.135],
      [0.045, -0.125],
      [0.078, -0.06],
      [0.086, 0.02],
      [0.072, 0.09],
      [0.03, 0.125],
      [0, 0.128],
    ],
    1.12,
  );
  body.use({ m: FLAT, c: [0.045, 0.035, 0.03] });
  lathe(
    [0, 1.665, -0.01],
    [
      [0, -0.12],
      [0.06, -0.11],
      [0.094, -0.03],
      [0.098, 0.04],
      [0.078, 0.1],
      [0.035, 0.128],
      [0, 0.132],
    ],
    1.06,
  );
  const arm = (p: V3[], hand: V3): void => {
    body.use({ m: FLAT, c: coat }).pipe(p, 0.052, 12);
    body.use({ m: FLAT, c: skin }).ball(hand, 0.047, 14, 9);
  };
  arm(
    [
      [0.225, 1.35, 0],
      [0.265, 1.08, -0.03],
      [0.19, 1.2, -0.33],
    ],
    [0.175, 1.22, -0.38],
  );
  arm(
    [
      [-0.225, 1.35, 0],
      [-0.275, 1.08, 0.02],
      [-0.27, 0.85, -0.04],
    ],
    [-0.268, 0.79, -0.05],
  );
  /* 背中のかばん */
  body.use({ m: FLAT, c: [0.34, 0.2, 0.12] }).box([0, 1.13, 0.2], [0.135, 0.19, 0.075], undefined, 1);
  body.use({ m: FLAT, c: [0.27, 0.16, 0.1] }).box([0, 1.03, 0.285], [0.1, 0.075, 0.02], undefined, 1);
  /* 電話 */
  const t: V3 = [0, 0.86, 0.5],
    n: V3 = [0, 0.5, -0.86];
  body.use({ m: FLAT, c: [0.03, 0.03, 0.035] }).box(PHONE, [0.038, 0.078, 0.005], [[1, 0, 0], t, mul(n, -1)], 1);
  body
    .use({ m: GLOW, c: [0.75, 0.95, 1.15] })
    .box(add(PHONE, mul(n, -0.006)), [0.034, 0.072, 0.0015], [[1, 0, 0], t, mul(n, -1)], 1);
  const leg = new Mesh();
  leg
    .use({ m: FLAT, c: [0.1, 0.11, 0.14] })
    .rod([0, 0, 0], [0, -0.42, 0], 0.095, 0.07, 14)
    .rod([0, -0.42, 0], [0, -0.74, 0.01], 0.07, 0.056, 14);
  leg.use({ m: FLAT, c: [0.55, 0.54, 0.52] }).box([0, -0.765, -0.055], [0.05, 0.042, 0.13], undefined, 1);
  return { body, leg };
}
