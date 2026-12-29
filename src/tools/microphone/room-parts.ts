/** 「音の位置」の登場物: 声を出す頭・スピーカ・床 [mm]。頭は口が原点で +x を向く */
import { clamp } from '@lib/num/clamp';
import { lathe, tube } from './lathe';
import type { M4, V3 } from './matrix';
import { axle, put } from './mics/kit';
import type { Item } from './paint';
import { plate, Shape } from './shape';

export const FLOOR = -330;
/** 輪切りを重ねた形。at(高さの割合 u, 角 a) が点を返す */
function skin(nu: number, na: number, at: (u: number, a: number) => V3): Shape {
  const s = new Shape(),
    P: V3[][] = [],
    N: V3[][] = [];
  for (let i = 0; i <= nu; i++) {
    P.push([]);
    N.push([]);
    for (let j = 0; j <= na; j++) {
      const u = i / nu,
        a = (j / na) * 2 * Math.PI,
        e = 0.004,
        p = at(u, a),
        q0 = at(Math.max(0, u - e), a),
        q1 = at(Math.min(1, u + e), a),
        /* 両端は 1 点に縮むので、わずかに内側で周りの向きを求める */
        w = clamp(u, e, 1 - e),
        r0 = at(w, a - 0.02),
        r1 = at(w, a + 0.02),
        d = q1.map((v, k) => v - q0[k]),
        c = r1.map((v, k) => v - r0[k]),
        n = [c[1] * d[2] - c[2] * d[1], c[2] * d[0] - c[0] * d[2], c[0] * d[1] - c[1] * d[0]],
        l = Math.hypot(...n) || 1;
      P[i].push(p);
      N[i].push([n[0] / l, n[1] / l, n[2] / l]);
    }
  }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < na; j++)
      s.quad(P[i][j], P[i][j + 1], P[i + 1][j + 1], P[i + 1][j], N[i][j], N[i][j + 1], N[i + 1][j + 1], N[i + 1][j]);
  return s;
}
const bump = (y: number, z: number, y0: number, z0: number, sy: number, sz: number): number =>
  Math.exp(-(((y - y0) / sy) ** 2) - ((z - z0) / sz) ** 2);
/** 点の列をなめらかにつなぐ（傾きは前後の点から決める） */
function ease(p: readonly (readonly number[])[], t: number): number[] {
  let i = 0;
  while (i < p.length - 2 && t > p[i + 1][0]) i++;
  const a = p[i],
    b = p[i + 1],
    z = p[Math.max(0, i - 1)],
    c = p[Math.min(p.length - 1, i + 2)],
    h = b[0] - a[0],
    k = Math.max(0, Math.min(1, (t - a[0]) / h));
  return a.map((v, j) => {
    const m0 = ((b[j] - z[j]) / (b[0] - z[0])) * h,
      m1 = ((c[j] - v) / (c[0] - a[0])) * h;
    return (
      (2 * k ** 3 - 3 * k * k + 1) * v +
      (k ** 3 - 2 * k * k + k) * m0 +
      (3 * k * k - 2 * k ** 3) * b[j] +
      (k ** 3 - k * k) * m1
    );
  });
}
/** 話す人の代わりの頭。口が原点で +x を向く。単色で、向きは鼻と耳、声の出口は口の黄色で示す */
export function person(): Item[] {
  const BODY: V3 = [0.42, 0.42, 0.405],
    BASE: V3 = [0.075, 0.08, 0.088],
    C: V3 = [-93, 0, 48],
    head = (u: number, a: number): V3 => {
      const t = Math.PI * u,
        dz = -Math.cos(t),
        st = Math.sin(t) ** 0.86,
        dx = st * Math.cos(a),
        dy = st * Math.sin(a),
        low = Math.max(0, -dz),
        y = dy * (76 - 20 * low * low),
        z = C[2] + dz * 114;
      let x = C[0] + dx * (dx > 0 ? 92 - 4 * low : 98);
      if (dx > 0) {
        const f = Math.min(1, dx * 2.4);
        /* 鼻と、眉から下のゆるいくぼみ */
        x += f * (19 * bump(y, z, 0, 31, 13 + (54 - Math.min(54, z)) * 0.16, 15) + 12 * bump(y, z, 0, 52, 11, 20));
        x -= f * (8 * bump(y, z, -30, 56, 17, 13) + 8 * bump(y, z, 30, 56, 17, 13));
        x += f * 5 * bump(y, z, 0, -38, 24, 15);
      }
      return [x, y, z];
    },
    items: Item[] = [{ shape: skin(130, 150, head), col: BODY, rough: 0.62 }];
  for (const s of [-1, 1])
    items.push({
      shape: skin(26, 28, (u, a) => {
        const t = Math.PI * u,
          r = Math.sin(t);
        return [
          -99 + 18 * r * Math.cos(a) + 5 * Math.cos(t),
          s * (76 + 8 * r * Math.sin(a) * s + 5 * Math.max(0, -Math.cos(a)) * r),
          38 - 31 * Math.cos(t),
        ];
      }),
      col: BODY,
      rough: 0.62,
    });
  /* 口: 声の出口。顔の丸みに沿わせ、横からも見えるようにする */
  const mouth = (wide: number, high: number, out: number, col: V3, glow = 0): Item => ({
    shape: skin(12, 48, (u, a) => {
      const z = -5 + high * u * Math.sin(a),
        [x, y] = head(Math.acos((C[2] - z) / 114) / Math.PI, wide * u * Math.cos(a));
      return [x + out * (1 - 0.6 * u * u), y * 1.004, z];
    }),
    col,
    rough: 0.5,
    glow,
  });
  items.push(mouth(0.62, 17, 1.6, [0.02, 0.02, 0.022]), mouth(0.5, 11, 3.4, [0.95, 0.72, 0.16], 0.85));
  /* 首と、床まで届く台 */
  const post = (prof: readonly (readonly number[])[], col: V3, rough: number): Item => ({
    shape: skin(70, 72, (u, a) => {
      const z = prof[0][0] + (prof[prof.length - 1][0] - prof[0][0]) * u,
        [, r] = ease(prof, z);
      return [-104 + r * Math.cos(a), r * 0.98 * Math.sin(a), z];
    }),
    col,
    rough,
  });
  items.push(
    post(
      [
        [-122, 60],
        [-100, 55],
        [-60, 52],
        [-10, 52],
      ],
      BODY,
      0.62,
    ),
  );
  items.push(
    post(
      [
        [FLOOR + 14, 66],
        [-200, 62],
        [-122, 60],
      ],
      BASE,
      0.7,
    ),
  );
  items.push(
    post(
      [
        [FLOOR, 104],
        [FLOOR + 8, 104],
        [FLOOR + 14, 98],
      ],
      BASE,
      0.7,
    ),
    { shape: disc(), at: spin(-104, 0, FLOOR + 14, 0, 98), col: BASE, rough: 0.7 },
  );
  return items;
}
export function speaker(): Item[] {
  const items: Item[] = [],
    box = (x0: number, x1: number, w: number, z0: number, z1: number, o: Omit<Item, 'shape'>): void =>
      void items.push({
        ...o,
        shape: plate(
          [
            [x0, -w],
            [x1, -w],
            [x1, w],
            [x0, w],
          ],
          z0,
          z1,
        ),
      });
  box(-190, -6, 88, FLOOR + 8, 70, { col: [0.3, 0.16, 0.08], rough: 0.4, grain: 0.7 });
  box(-6, 0, 85, FLOOR + 11, 67, { col: [0.05, 0.052, 0.057], rough: 0.7 });
  box(-180, -14, 78, FLOOR, FLOOR + 8, { col: [0.02, 0.02, 0.022], rough: 0.6 });
  const cone = (z: number, r: number): void => {
    const at = axle(0, z),
      add = (prof: readonly (readonly [number, number])[], o: Omit<Item, 'shape' | 'at'>): void =>
        void items.push({ ...o, shape: lathe(prof).skin, at });
    add(
      [
        [r, 0.2],
        [r + 7, 0.2],
        [r + 7, 5],
        [r + 2, 5],
      ],
      { col: [0.4, 0.42, 0.45], metal: 0.8, rough: 0.35 },
    );
    add(
      [
        [r * 0.86, 0.2],
        [r, 0.2],
        [r, 2],
        [r * 0.93, 6],
        [r * 0.86, 2],
      ],
      { col: [0.02, 0.02, 0.022], rough: 0.5 },
    );
    add(
      [
        [r * 0.3, 0.3],
        [r * 0.88, 0.3],
        [r * 0.88, 2],
        [r * 0.3, 0.8],
      ],
      { col: [0.13, 0.135, 0.145], rough: 0.6 },
    );
    add(
      [
        [0, 0.3],
        [r * 0.34, 0.3],
        [r * 0.3, 4],
        [r * 0.18, 8],
        [0, 9.5],
      ],
      { col: [0.2, 0.205, 0.22], rough: 0.35 },
    );
  };
  cone(-185, 66);
  cone(-10, 26);
  return items;
}
/** 床・同心円（距離の目盛り）・広がる音の輪・指向性の形に使う平たい円 */
export const disc = (): Shape => {
  const s = new Shape(),
    n = 120;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 12; j++) {
      const p = (k: number, l: number): V3 => [
        (l / 12) * Math.cos((2 * Math.PI * k) / n),
        (l / 12) * Math.sin((2 * Math.PI * k) / n),
        0,
      ];
      s.quad(p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j), [0, 0, 1]);
    }
  return s;
};
export const ring = (r0: number, r1 = 1): Shape => lathe(tube(r0, r1, 0, 0.001)).skin;
export const spin = (x: number, y: number, z: number, a: number, s = 1): M4 => {
  const m = put(x, y, z),
    c = Math.cos(a),
    d = Math.sin(a);
  m[0] = c * s;
  m[1] = d * s;
  m[4] = -d * s;
  m[5] = c * s;
  return m;
};
