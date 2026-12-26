/** 船の形。前が +x、原点は船の中心の水面 */
import { chain, mix, RZ, rng, T, type V3 } from './math';
import { type Col, METAL, Mesh } from './mesh';
import { WEAR } from './traffic-kit';
export interface Ship {
  mesh: Mesh;
  len: number;
  wid: number;
  top: number;
}
/** 船体。前が +x。断面を並べて張る */
function hull(
  m: Mesh,
  L: number,
  B: number,
  free: number,
  draft: number,
  col: Col,
  boot: Col,
  deck: Col,
  sheer = 0.35,
  full = 0.62,
): void {
  const N = 16,
    half = L / 2;
  const w = (t: number) =>
    (B / 2) *
    (t > full ? Math.sqrt(Math.max(0, 1 - ((t - full) / (1 - full)) ** 2.1)) : t < 0.12 ? mix(0.82, 1, t / 0.12) : 1);
  const sec = (i: number): V3[] => {
    const t = i / N,
      x = -half + t * L,
      b = w(t),
      sh = free + sheer * free * (Math.abs(t - 0.4) / 0.6) ** 2,
      rake = t > full ? ((t - full) / (1 - full)) ** 2 * free * 0.55 : 0;
    return [
      [x + rake, b, sh],
      [x + rake * 0.3, b * 0.96, 0.25],
      [x, b * 0.9, 0],
      [x, b * 0.5, -draft],
      [x, 0, -draft],
    ];
  };
  const fl = (p: V3): V3 => [p[0], -p[1], p[2]];
  for (let i = 0; i < N; i++) {
    const a = sec(i),
      b = sec(i + 1);
    m.as(METAL, () => {
      for (let k = 0; k < 4; k++) {
        const c = k === 0 ? col : boot;
        m.quad(a[k], b[k], b[k + 1], a[k + 1], c);
        m.quad(fl(b[k]), fl(a[k]), fl(a[k + 1]), fl(b[k + 1]), c);
      }
    });
    m.quad(fl(a[0]), fl(b[0]), b[0], a[0], deck);
  }
  const s = sec(0);
  m.quad(s[0], s[1], fl(s[1]), fl(s[0]), col);
  m.quad(s[1], s[2], fl(s[2]), fl(s[1]), boot);
}
const sail = (m: Mesh, a: V3, b: V3, c: V3, col: Col, belly: number, d?: V3) => {
  const N = 6,
    P = (u: number, v: number): V3 => {
      const p0 = [0, 1, 2].map((i) => mix(a[i], b[i], u)),
        top = d ?? c,
        p1 = [0, 1, 2].map((i) => mix(c[i], top[i], u)),
        q = [0, 1, 2].map((i) => mix(p0[i], p1[i], v));
      q[1] += belly * Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.1 + 0.05) * Math.PI);
      return q as unknown as V3;
    };
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      m.quad(P(i / N, j / N), P((i + 1) / N, j / N), P((i + 1) / N, (j + 1) / N), P(i / N, (j + 1) / N), col);
};
export function yacht(L = 11, col: Col = '#f2f2ee', sails = false): Ship {
  const m = new Mesh(),
    H = L * 1.28,
    B = L * 0.3;
  hull(m, L, B, L * 0.095, 0.5, col, '#23476b', '#c9a878', 0.3, 0.3);
  const z = L * 0.095;
  m.block(z, [-L * 0.12, L * 0.2, -B * 0.28, B * 0.28], z + 0.62, [-L * 0.1, L * 0.14, -B * 0.24, B * 0.24], '#ecece6');
  m.panes('y', -B * 0.265, -1, -L * 0.09, L * 0.13, z + 0.12, z + 0.5, 4, 1, 0.5, 0.2);
  m.panes('y', B * 0.265, 1, -L * 0.09, L * 0.13, z + 0.12, z + 0.5, 4, 1, 0.5, 0.2);
  const mx = L * 0.06;
  m.as(METAL, () => {
    m.rod([mx, 0, z], [mx, 0, H], 0.085, '#c8ccce', 8, 0.055);
    m.rod([mx, 0, z + 1.4], [-L * 0.36, 0, z + 1.5], 0.07, '#c8ccce', 6);
  });
  for (const p of [
    [L * 0.49, 0, z * 1.2],
    [-L * 0.48, 0, z],
    [mx, B * 0.45, z],
    [mx, -B * 0.45, z],
  ] as V3[])
    m.rod(p, [mx, 0, H - 0.15], 0.014, '#8b9194', 4);
  for (const s of [-1, 1]) m.rod([mx, 0, H * 0.58], [mx, s * B * 0.34, H * 0.58], 0.025, '#c8ccce', 5);
  if (sails) {
    sail(m, [mx - 0.12, 0, z + 1.6], [-L * 0.35, 0, z + 1.65], [mx - 0.1, 0, H - 0.5], '#f5f3ea', 0.5);
    sail(m, [L * 0.46, 0, z + 0.5], [mx + 0.3, 0.3, z + 1], [mx + 0.12, 0, H - 0.9], '#f5f3ea', 0.55);
  } else m.rod([mx - 0.2, 0, z + 1.62], [-L * 0.35, 0, z + 1.68], 0.17, '#2b4b74', 7, 0.1);
  m.in(T(-L * 0.36, 0.25, z + 0.1), () => sit(m, WEAR[3]));
  m.in(T(-L * 0.24, -0.5, z + 0.1), () => sit(m, WEAR[1]));
  return { mesh: m, len: L, wid: B, top: H };
}
function sit(m: Mesh, wear: Col) {
  m.rod([0, 0, 0.25], [0.02, 0, 0.8], 0.15, wear, 7, 0.17);
  m.ball([0.03, 0, 1.02], 0.12, '#c79a78', 8, 6, [1, 0.9, 1.1]);
  m.ball([0, 0, 1.06], 0.122, '#3a2d24', 8, 6);
  m.rod([0, 0, 0.3], [0.4, 0, 0.3], 0.1, '#2f3942', 6);
}
/** 観光船。屋根の上にも席がある */
export function tour(L = 22, col: Col = '#f4f5f2', line: Col = '#2a6aa8'): Ship {
  const m = new Mesh(),
    B = L * 0.25,
    f = 1.35;
  hull(m, L, B, f, 0.9, col, line, '#b9b4a6', 0.35, 0.68);
  m.box(-L * 0.42, L * 0.22, -B * 0.42, B * 0.42, f, f + 2.2, '#f2f3ef');
  for (const s of [-1, 1])
    m.panes('y', s * B * 0.42, s, -L * 0.4, L * 0.2, f + 0.6, f + 2, Math.round(L * 0.42), 1, 1.15, 1.0);
  m.panes('x', L * 0.22, 1, -B * 0.4, B * 0.4, f + 0.7, f + 2, 4, 1, 1, 0.95);
  m.box(-L * 0.44, L * 0.24, -B * 0.45, B * 0.45, f + 2.2, f + 2.32, line);
  m.box(L * 0.06, L * 0.18, -B * 0.24, B * 0.24, f + 2.3, f + 4.2, '#f2f3ef');
  m.panes('x', L * 0.18, 1, -B * 0.22, B * 0.22, f + 3, f + 4.1, 3, 1, 0.8, 0.8);
  for (const s of [-1, 1]) m.panes('y', s * B * 0.24, s, L * 0.07, L * 0.17, f + 3, f + 4.1, 2, 1, 0.9, 0.8);
  for (const s of [-1, 1]) {
    m.rod([-L * 0.43, s * B * 0.43, f + 3.3], [L * 0.05, s * B * 0.43, f + 3.3], 0.03, '#e8e8e4', 5);
    for (let i = 0; i < 9; i++) {
      const x = mix(-L * 0.43, L * 0.05, i / 8);
      m.rod([x, s * B * 0.43, f + 2.3], [x, s * B * 0.43, f + 3.3], 0.025, '#e8e8e4', 4);
    }
    m.rod([L * 0.25, s * B * 0.42, f + 1.1], [L * 0.47, s * B * 0.1, f + 1.6], 0.03, '#e8e8e4', 5);
  }
  const r = rng(5);
  for (let i = 0; i < 12; i++)
    m.in(chain(T(mix(-L * 0.4, L * 0.0, r()), (r() - 0.5) * B * 0.65, f + 2.2), RZ(r() * 0.8 - 0.4)), () =>
      sit(m, WEAR[i % 8]),
    );
  m.rod([L * 0.1, 0, f + 4.2], [L * 0.09, 0, f + 6.4], 0.05, '#d5d8d8', 6);
  return { mesh: m, len: L, wid: B, top: f + 6.4 };
}
/** 作業船・小さな貨物船 */
export function barge(L = 34, col: Col = '#2c4a63', load: 'sand' | 'box' = 'sand'): Ship {
  const m = new Mesh(),
    B = L * 0.2,
    f = 1.5;
  hull(m, L, B, f, 1.6, col, '#7d3226', '#7e7a70', 0.3, 0.76);
  m.box(-L * 0.24, L * 0.33, -B * 0.4, B * 0.4, f, f + 0.7, '#8b3f2f', '#5b5248');
  if (load === 'sand')
    for (let i = 0; i < 4; i++)
      m.ball([mix(-L * 0.16, L * 0.25, i / 3), 0, f + 0.35], B * 0.42, '#b59b6c', 14, 6, [1.25, 0.9, 0.42]);
  else
    for (let i = 0; i < 4; i++)
      m.box(
        -L * 0.2 + i * L * 0.13,
        -L * 0.2 + i * L * 0.13 + L * 0.12,
        -B * 0.36,
        B * 0.36,
        f + 0.6,
        f + 2.7,
        ['#9c4a30', '#3b6a86', '#7b8287', '#b08a3a'][i],
      );
  m.box(-L * 0.44, -L * 0.28, -B * 0.36, B * 0.36, f, f + 2.3, '#eceae2');
  m.box(-L * 0.42, -L * 0.3, -B * 0.28, B * 0.28, f + 2.3, f + 4.4, '#eceae2');
  m.panes('x', -L * 0.3, 1, -B * 0.27, B * 0.27, f + 3.1, f + 4.2, 4, 1, 0.8, 0.85);
  for (const s of [-1, 1]) {
    m.panes('y', s * B * 0.28, s, -L * 0.415, -L * 0.305, f + 3.1, f + 4.2, 3, 1, 0.9, 0.85);
    m.panes('y', s * B * 0.36, s, -L * 0.43, -L * 0.29, f + 0.6, f + 1.9, 3, 1, 0.55, 0.55);
  }
  m.box(-L * 0.43, -L * 0.29, -B * 0.32, B * 0.32, f + 4.4, f + 4.55, '#c65b2b');
  m.rod([-L * 0.36, 0, f + 4.5], [-L * 0.36, 0, f + 9], 0.07, '#d8d8d2', 6, 0.04);
  m.rod([-L * 0.36, -1, f + 7.4], [-L * 0.36, 1, f + 7.4], 0.04, '#d8d8d2', 5);
  m.rod([L * 0.42, 0, f + 0.4], [L * 0.42, 0, f + 5], 0.06, '#d8d8d2', 6, 0.04);
  return { mesh: m, len: L, wid: B, top: f + 9 };
}
/** 帆を張った大きな船。横の帆を持つ 3 本マスト */
export function tallship(L = 48, masts = 3): Ship {
  const m = new Mesh(),
    B = L * 0.18,
    f = L * 0.062,
    H = L * 0.78;
  hull(m, L, B, f, 2.2, '#1f2b36', '#7a2f25', '#b58f5e', 0.55, 0.6);
  for (const s of [-1, 1])
    m.tube(
      [0, 1, 2, 3, 4, 5].map((i) => {
        const x = mix(-L * 0.48, L * 0.22, i / 5);
        return [x, s * (B / 2 + 0.02), f * 0.82 + Math.abs(i - 2) * 0.05] as V3;
      }),
      0.11,
      '#d9c48a',
      5,
    );
  m.rod([L * 0.46, 0, f * 1.25], [L * 0.68, 0, f * 2.3], 0.22, '#9a7044', 8, 0.1);
  m.box(-L * 0.4, -L * 0.3, -B * 0.22, B * 0.22, f, f + 1.7, '#e6dcc3');
  m.box(-L * 0.02, L * 0.05, -B * 0.2, B * 0.2, f, f + 1.4, '#e6dcc3');
  const xs = masts === 3 ? [L * 0.27, -L * 0.03, -L * 0.31] : [L * 0.18, -L * 0.16];
  xs.forEach((x, k) => {
    const h = H * [0.93, 1, 0.84][k];
    m.rod([x, 0, f], [x, 0, h], 0.26, '#a87b4b', 8, 0.09);
    const lv = [0.36, 0.56, 0.74, 0.9];
    lv.forEach((q, j) => {
      const z = h * q,
        w = B * (1.55 - j * 0.27);
      m.rod([x + 0.3, -w, z], [x + 0.3, w, z], 0.11, '#a87b4b', 6);
      if (j && (k < 2 || j < 4)) {
        const z0 = h * lv[j - 1] + 0.25,
          w0 = B * (1.55 - (j - 1) * 0.27) * 0.95,
          N = 6;
        const P = (u: number, v: number): V3 => [
          x + 0.35 + Math.sin(u * Math.PI) * Math.sin(v * Math.PI * 0.85 + 0.25) * 1.15,
          mix(-1, 1, u) * mix(w0, w * 0.95, v),
          mix(z0, z - 0.1, v),
        ];
        for (let a = 0; a < N; a++)
          for (let b = 0; b < 4; b++)
            m.quad(
              P(a / N, b / 4),
              P((a + 1) / N, b / 4),
              P((a + 1) / N, (b + 1) / 4),
              P(a / N, (b + 1) / 4),
              '#efe7d2',
            );
      }
    });
    for (const s of [-1, 1])
      for (const d of [-1.4, 0, 1.4]) m.rod([x + d - 0.7, s * B * 0.47, f], [x, 0, h * 0.6], 0.03, '#2a2622', 4);
  });
  const bow: V3 = [L * 0.68, 0, f * 2.3];
  for (const q of [0.52, 0.72, 0.88]) m.rod(bow, [xs[0], 0, H * 0.93 * q], 0.03, '#2a2622', 4);
  sail(m, [L * 0.64, 0, f * 2.4], [L * 0.36, 0, f * 2.2], [xs[0] + 1.1, 0, H * 0.62], '#f1ead8', 0.8);
  sail(m, [L * 0.52, 0, f * 2], [L * 0.32, 0, f * 1.9], [xs[0] + 0.7, 0, H * 0.44], '#f1ead8', 0.6);
  for (let k = 1; k < xs.length; k++) m.rod([xs[k - 1], 0, H * 0.5], [xs[k], 0, H * 0.8], 0.03, '#2a2622', 4);
  if (masts === 3)
    sail(m, [xs[2] - 0.4, 0, f + 3], [-L * 0.52, 0, f + 3.6], [xs[2] - 0.4, 0, H * 0.4], '#f1ead8', 0.7, [
      -L * 0.47,
      0,
      H * 0.52,
    ]);
  return { mesh: m, len: L * 1.02, wid: B, top: H };
}
/** 細長い運河の船（ナローボート）。上の水路を通る */
export function narrow(L = 19, col: Col = '#a5262b'): Ship {
  const m = new Mesh(),
    B = 2.1,
    f = 0.62;
  hull(m, L, B, f, 0.5, '#23282c', '#1b1f22', '#7c6f5c', 0.35, 0.82);
  m.box(-L * 0.36, L * 0.32, -B * 0.42, B * 0.42, f - 0.1, f + 1.15, col, '#c9c2ae');
  m.box(-L * 0.35, L * 0.31, -B * 0.43, B * 0.43, f + 0.2, f + 0.3, '#d9b64a');
  for (const s of [-1, 1])
    m.panes('y', s * B * 0.42, s, -L * 0.33, L * 0.29, f + 0.4, f + 1, 7, 1, 0.8, 0.45, '#26323a');
  for (const [x, c] of [
    [-L * 0.2, '#3c6a4a'],
    [L * 0.05, '#2f4f7c'],
    [L * 0.2, '#b98a2a'],
  ] as const)
    m.box(x - 0.35, x + 0.35, -0.35, 0.35, f + 1.15, f + 1.45, c, '#6b7f4d');
  m.rod([L * 0.27, 0, f + 1.1], [L * 0.27, 0, f + 1.7], 0.07, '#1b1f22', 7, 0.07, true);
  m.in(T(-L * 0.41, 0.1, f + 0.05), () => sit(m, WEAR[1]));
  m.rod([-L * 0.42, 0, f + 0.9], [-L * 0.49, 0, f + 0.8], 0.04, '#c8a24a', 6);
  return { mesh: m, len: L, wid: B, top: f + 1.8 };
}
/** 港の大きな貨物船 */
export function cargo(L = 140, col: Col = '#1f4c6e'): Ship {
  const m = new Mesh(),
    B = L * 0.16,
    f = L * 0.065,
    r = rng(12);
  hull(m, L, B, f, 4, col, '#8b3a2c', '#7f5a48', 0.2, 0.84);
  const paint = ['#a8472f', '#2f6f8f', '#8d9498', '#c08a33', '#3f7256', '#d5d2c8'];
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 7; j++) {
      const x = -L * 0.2 + i * L * 0.066,
        w = (B * 0.9) / 7,
        y = -B * 0.45 + j * w,
        n = 2 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++)
        m.box(
          x,
          x + L * 0.062,
          y + 0.06,
          y + w - 0.06,
          f + 0.6 + k * 2.7,
          f + 3.2 + k * 2.7,
          paint[Math.floor(r() * 6)],
        );
    }
  m.box(-L * 0.36, -L * 0.24, -B * 0.42, B * 0.42, f, f + 17, '#eceae2');
  m.box(-L * 0.345, -L * 0.25, -B * 0.5, B * 0.5, f + 17, f + 20, '#eceae2');
  m.panes('x', -L * 0.25, 1, -B * 0.48, B * 0.48, f + 17.6, f + 19.6, 10, 1, 1.6, 1.5);
  for (const s of [-1, 1]) m.panes('y', s * B * 0.42, s, -L * 0.355, -L * 0.245, f + 1, f + 16.5, 5, 5, 1.2, 1.2);
  m.box(-L * 0.43, -L * 0.37, -B * 0.16, B * 0.16, f, f + 19, '#c9652f', '#23282b');
  m.rod([-L * 0.3, 0, f + 20], [-L * 0.3, 0, f + 28], 0.4, '#d8d8d2', 8, 0.2);
  m.rod([L * 0.43, 0, f], [L * 0.43, 0, f + 15], 0.4, '#d8d8d2', 8, 0.2);
  return { mesh: m, len: L, wid: B, top: f + 28 };
}
/** 押し船（タグボート）。前の縁に黒いゴムを巻く */
export function tug(L = 32): Ship {
  const m = new Mesh(),
    B = L * 0.31,
    f = 2.2;
  hull(m, L, B, f, 2, '#23282c', '#8b3a2c', '#8f6a4e', 0.5, 0.7);
  m.box(-L * 0.12, L * 0.24, -B * 0.32, B * 0.32, f, f + 3, '#eceae2');
  m.box(-L * 0.02, L * 0.17, -B * 0.24, B * 0.24, f + 3, f + 5.8, '#d9622b', '#eceae2');
  m.panes('x', L * 0.17, 1, -B * 0.22, B * 0.22, f + 4, f + 5.5, 4, 1, 1.2, 1.2);
  for (const s of [-1, 1]) m.panes('y', s * B * 0.24, s, -L * 0.01, L * 0.16, f + 4, f + 5.5, 3, 1, 1.4, 1.2);
  for (const s of [-1, 1])
    m.rod([-L * 0.08, s * B * 0.2, f + 3], [-L * 0.08, s * B * 0.2, f + 7], 0.5, '#2b3034', 10, 0.5, true);
  m.rod([L * 0.05, 0, f + 5.8], [L * 0.05, 0, f + 11], 0.16, '#d8d8d2', 6, 0.08);
  m.ball([L * 0.47, 0, f * 0.95], 1, '#17191b', 10, 6, [1.1, B * 0.24, 0.9]);
  return { mesh: m, len: L, wid: B, top: f + 11 };
}
