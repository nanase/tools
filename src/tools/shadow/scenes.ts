/** 選んで見られる 8 つの場面。長さはメートル */
import type { Look } from './engine';
import type { LightDef } from './light';
import { add, cross, FLAT, GLOW, LEAF, lerp3, Mesh, mul, norm, rng, sub, type V3 } from './mesh';

export interface Scene {
  id: string;
  name: string;
  note: string;
  build: () => Mesh;
  /** 空の見え方を数える範囲 */
  sky: { c: V3; r: number };
  light: LightDef;
  look: Look;
  cam: { at: V3; yaw: number; pitch: number; dist: number; fov: number };
  /** 解像度の基準。見どころごとの解像度をこの値から決める */
  n: number;
  /** 光源の大きさ。太陽は度、電球は cm */
  size: number;
  /** 注視点からいちばん遠い物までの距離 [m]。光源の位置へ動く間の奥行きの範囲 */
  reach?: number;
}
const DAY: Omit<Look, 'sat'> = {
  sun: [3.1, 2.86, 2.5],
  sky: [0.62, 0.78, 1.02],
  gnd: [0.34, 0.31, 0.27],
  fog: [0.66, 0.77, 0.88],
  fogD: 90,
  amb: 0.62,
  exp: 0.62,
};
const WHITE: V3 = [0.78, 0.76, 0.72],
  IRON: V3 = [0.055, 0.06, 0.065];

/* ---------- 部品 ---------- */
function chair(m: Mesh, c: V3, yaw: number, col: V3 = [1, 1, 1]): void {
  const C = Math.cos(yaw),
    S = Math.sin(yaw),
    q = (x: number, y: number, z: number): V3 => [c[0] + x * C + z * S, c[1] + y, c[2] - x * S + z * C],
    side = norm(sub(q(1, 0, 0), q(0, 0, 0)));
  m.use({ t: 'wood', c: col });
  for (const x of [-0.2, 0.2]) {
    m.beam(q(x, 0, 0.2), q(x, 0.43, 0.19), 0.036, 0.036, side, 0.08);
    m.beam(q(x, 0, -0.22), q(x, 0.43, -0.19), 0.036, 0.036, side, 0.08);
    m.beam(q(x, 0.43, -0.19), q(x, 0.9, -0.27), 0.036, 0.034, side, 0.08);
    m.beam(q(x, 0.2, 0.19), q(x, 0.2, -0.2), 0.024, 0.02, [0, 1, 0], 0.1);
  }
  m.beam(q(-0.2, 0.39, 0.185), q(0.2, 0.39, 0.185), 0.022, 0.05, [0, 1, 0], 0.1);
  m.beam(q(-0.2, 0.39, -0.185), q(0.2, 0.39, -0.185), 0.022, 0.05, [0, 1, 0], 0.1);
  const fr = norm(sub(q(0, 0, 1), q(0, 0, 0)));
  m.box(q(0, 0.445, 0), [0.23, 0.014, 0.22], [side, [0, 1, 0], fr], 0.06);
  for (const [h, z] of [
    [0.62, -0.222],
    [0.74, -0.243],
    [0.86, -0.263],
  ])
    m.beam(q(-0.2, h, z), q(0.2, h, z), 0.016, 0.06, [0, 1, 0], 0.1);
}
function bench(m: Mesh, c: V3, yaw: number): void {
  const C = Math.cos(yaw),
    S = Math.sin(yaw),
    q = (x: number, y: number, z: number): V3 => [c[0] + x * C + z * S, c[1] + y, c[2] - x * S + z * C];
  m.use({ m: FLAT, c: IRON });
  for (const x of [-0.72, 0.72]) {
    m.pipe([q(x, 0, 0.24), q(x, 0.4, 0.22), q(x, 0.4, -0.18), q(x, 0.82, -0.3)], 0.018, 8);
    m.pipe([q(x, 0, -0.24), q(x, 0.4, -0.18)], 0.018, 8);
  }
  m.use({ t: 'wood', c: [0.8, 0.74, 0.66] });
  for (const z of [-0.14, -0.02, 0.1, 0.22]) m.beam(q(-0.85, 0.43, z), q(0.85, 0.43, z), 0.03, 0.1, [0, 1, 0], 0.15);
  for (const [y, z] of [
    [0.56, -0.2],
    [0.69, -0.235],
    [0.8, -0.27],
  ])
    m.beam(q(-0.85, y, z), q(0.85, y, z), 0.026, 0.09, [0, 0.3, 1], 0.15);
}
/** 枝を伸ばす。先まで来たら tip を呼ぶ */
function branch(
  m: Mesh,
  r: () => number,
  p: V3,
  d: V3,
  L: number,
  rad: number,
  depth: number,
  spread: number,
  tip: (p: V3, d: V3, k: number) => void,
  lift = 0.12,
): void {
  let a = p,
    dir = norm(d),
    R = rad;
  const n = depth > 3 ? 4 : 3;
  for (let k = 0; k < n; k++) {
    dir = norm(add(dir, [(r() - 0.5) * 0.35, lift * (0.5 + r()), (r() - 0.5) * 0.35]));
    const b = add(a, mul(dir, L / n)),
      R2 = R * 0.86;
    m.rod(a, b, R, R2, depth > 2 ? 10 : depth > 1 ? 6 : 4, 1, false);
    a = b;
    R = R2;
    if (depth <= 2) tip(a, dir, depth);
    if (depth > 1 && k >= 1) {
      const t = r() * 6.28,
        x = norm(cross(dir, [0.3, 1, 0.2])),
        y = cross(dir, x),
        s = add(mul(x, Math.cos(t)), mul(y, Math.sin(t)));
      branch(
        m,
        r,
        a,
        add(mul(dir, 1 - spread * 0.5), mul(s, spread)),
        L * (0.62 + r() * 0.2),
        R * 0.62,
        depth - 1,
        spread,
        tip,
        lift,
      );
    }
  }
  if (depth > 1)
    branch(
      m,
      r,
      a,
      add(dir, [(r() - 0.5) * 0.7, 0.1, (r() - 0.5) * 0.7]),
      L * 0.72,
      R * 0.8,
      depth - 1,
      spread,
      tip,
      lift,
    );
}
function leafyTree(m: Mesh, c: V3, seed: number, h: number, leaves: number, trunk = 0.17, size = 0.13): void {
  const r = rng(seed),
    tips: V3[] = [];
  m.use({ t: 'bark' });
  const top = add(c, [0.1, h, 0.05]);
  m.rod(add(c, [0, -0.1, 0]), add(c, [0.02, 0.25, 0]), trunk * 1.7, trunk * 1.12, 16, 3, false);
  m.rod(add(c, [0.02, 0.25, 0]), top, trunk * 1.12, trunk * 0.8, 16, 8, false);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05 + r() * 0.5;
    branch(
      m,
      r,
      lerp3(c, top, 0.82 + 0.18 * (k / 5)),
      [Math.cos(a), 0.45 + r() * 0.5, Math.sin(a)],
      h * 0.62,
      trunk * 0.42,
      3,
      0.8,
      (p) => tips.push(p),
    );
  }
  for (let k = 0; k < leaves; k++) {
    const p = tips[Math.floor(r() * tips.length)],
      o: V3 = [(r() - 0.5) * 0.62, (r() - 0.5) * 0.42, (r() - 0.5) * 0.62],
      g = r();
    m.use({ m: LEAF, c: [0.13 + g * 0.13, 0.27 + g * 0.17, 0.045 + g * 0.03] });
    const a = r() * 6.28;
    m.leaf(
      add(p, o),
      [Math.cos(a), -0.25 - r() * 0.5, Math.sin(a)],
      [(r() - 0.5) * 0.9, 1, (r() - 0.5) * 0.9],
      size * (0.7 + r() * 0.6),
    );
  }
}

/** 奥の並木と生け垣 */
function backdrop(m: Mesh, z: number, seed: number, half = 16): void {
  const r = rng(seed);
  m.cast ||= m.i.length;
  for (let x = -half; x <= half; x += 3.1)
    leafyTree(m, [x + r() * 1.2, 0, z - 1.5 - r() * 2.5], seed + Math.round(x * 7), 2.7 + r() * 0.9, 620, 0.16, 0.5);
  m.use({ m: FLAT, c: [0.05, 0.085, 0.03] }).box([0, 0.6, z], [half + 6, 0.6, 0.35], undefined, 0.6);
  for (let k = 0; k < half * 420; k++) {
    const g = r();
    m.use({ m: LEAF, c: [0.09 + g * 0.09, 0.19 + g * 0.13, 0.04] });
    const a = r() * 6.28,
      top = r() < 0.35;
    m.leaf(
      [
        (r() - 0.5) * 2 * (half + 6),
        top ? 1.17 + r() * 0.1 : r() * 1.2,
        top ? z + (r() - 0.5) * 0.8 : z + 0.34 + r() * 0.12,
      ],
      [Math.cos(a), 0.3, Math.sin(a) + 0.4],
      [0, 0.6, 1],
      0.085 + r() * 0.055,
    );
  }
}

/* ---------- 場面 ---------- */
const chairs = (): Mesh => {
  const m = new Mesh();
  m.use({ t: 'pave' }).ground(0, 3.4, 60, 0.07);
  chair(m, [-0.42, 0, -0.1], 0.62);
  m.use({ m: FLAT, c: [0.72, 0.13, 0.07] }).ball([0.62, 0.17, 0.38], 0.17);
  /* 鉢植え */
  m.use({ m: FLAT, c: [0.5, 0.24, 0.14] }).lathe(
    [0.72, 0, -0.62],
    [
      [0, 0],
      [0.12, 0],
      [0.17, 0.27],
      [0.185, 0.27],
      [0.185, 0.31],
      [0.16, 0.31],
      [0.155, 0.26],
      [0, 0.26],
    ],
  );
  const r = rng(5);
  for (let k = 0; k < 46; k++) {
    const a = r() * 6.28,
      g = r();
    m.use({ m: LEAF, c: [0.12 + g * 0.1, 0.27 + g * 0.16, 0.07] });
    const p: V3 = [0.72 + Math.cos(a) * 0.05, 0.26, -0.62 + Math.sin(a) * 0.05],
      d: V3 = [Math.cos(a) * (0.3 + r() * 0.8), 1, Math.sin(a) * (0.3 + r() * 0.8)];
    m.leaf(p, d, [Math.cos(a), 0.4, Math.sin(a)], 0.24 + r() * 0.3, 0.16);
  }
  return m;
};
const komorebi = (): Mesh => {
  const m = new Mesh();
  m.use({ t: 'grass', c: [0.95, 1.12, 0.8] }).ground(0, 5, 70, 0.11, [0, 0], 0.13);
  m.use({ t: 'soil', c: [1.6, 1.46, 1.26] }).patch([-14, 0.008, 1.9], [28, 0, 0.6], [0.05, 0, -1.7], 0.14);
  const r = rng(9);
  leafyTree(m, [-1.9, 0, -1.6], 12, 3.1, 7600, 0.17, 0.16);
  leafyTree(m, [2.9, 0, -3.4], 31, 3.4, 6000, 0.19, 0.17);
  bench(m, [0.55, 0, -0.55], 0.25);
  /* 落ち葉 */
  for (let k = 0; k < 420; k++) {
    const g = r();
    m.use({ m: LEAF, c: [0.3 + g * 0.22, 0.2 + g * 0.12, 0.05] });
    const a = r() * 6.28;
    m.leaf(
      [(r() - 0.5) * 11, 0.012, (r() - 0.5) * 9 - 0.5],
      [Math.cos(a), 0.05, Math.sin(a)],
      [0, 1, 0],
      0.06 + r() * 0.05,
    );
  }
  backdrop(m, -8.5, 200);
  return m;
};
const fence = (): Mesh => {
  const m = new Mesh();
  m.use({ t: 'pave' }).ground(0, 4.2, 60, 0.08);
  m.use({ m: FLAT, c: IRON });
  for (let x = -5.2; x <= 5.2; x += 0.13) m.rod([x, 0.12, -0.9], [x, 1.12, -0.9], 0.0085, 0.0085, 8, 4);
  for (const y of [0.12, 0.98, 1.12]) m.beam([-5.2, y, -0.9], [5.2, y, -0.9], 0.026, 0.026, [0, 1, 0], 0.15);
  for (let x = -5.2; x <= 5.21; x += 1.3) {
    m.beam([x, 0, -0.9], [x, 1.2, -0.9], 0.05, 0.05, [0, 0, 1], 0.12);
    m.ball([x, 1.235, -0.9], 0.042, 16, 10);
  }
  /* 石の縁と植え込み */
  m.use({ t: 'conc', c: [0.95, 0.94, 0.9] }).box([0, 0.06, -0.9], [5.3, 0.06, 0.11], undefined, 0.12);
  m.use({ t: 'grass', c: [0.9, 1.1, 0.78] }).patch([-30, 0.02, -1.0], [60, 0, 0], [0, 0, -30], 0.7);
  backdrop(m, -7, 300);
  return m;
};
const stairs = (): Mesh => {
  const m = new Mesh();
  m.use({ t: 'pave' }).ground(0, 4.5, 60, 0.12, [0, 1.6]);
  m.use({ t: 'conc', c: [1.12, 1.1, 1.06] });
  const N = 9,
    H = 0.165,
    G = 0.31;
  for (let k = 0; k < N; k++) {
    m.patch([-1.7, k * H, -k * G], [3.4, 0, 0], [0, H, 0], 0.07);
    m.patch([-1.7, (k + 1) * H, -k * G], [3.4, 0, 0], [0, 0, -(k === N - 1 ? 9 : G)], 0.07);
  }
  for (const s of [-1, 1])
    for (let k = 0; k < N; k++) {
      /* 階段の横の壁 */
      const x = s * 1.7;
      if (s > 0) m.patch([x, 0, -k * G], [0, 0, k === N - 1 ? -5 : -G], [0, (k + 1) * H, 0], 0.12);
      else
        m.patch(
          [x, 0, k === N - 1 ? -k * G - 5 : -(k + 1) * G],
          [0, 0, k === N - 1 ? 5 : G],
          [0, (k + 1) * H, 0],
          0.12,
        );
    }
  /* 上の広場を支える石垣と芝生 */
  const zt = -(N - 1) * G - 0.1;
  for (const s of [-1, 1]) {
    m.use({ t: 'brick', c: [1.15, 1.08, 1] }).box(
      [s * 9.7, (N * H) / 2 - 0.03, zt - 0.15],
      [8, (N * H) / 2 - 0.03, 0.15],
      undefined,
      0.16,
    );
    m.use({ t: 'conc', c: [1.1, 1.08, 1.04] }).box([s * 9.7, N * H + 0.01, zt - 0.13], [8, 0.05, 0.2], undefined, 0.16);
    m.use({ t: 'grass', c: [0.9, 1.1, 0.78] }).patch(
      s > 0 ? [1.7, N * H - 0.03, zt - 0.3] : [-30, N * H - 0.03, zt - 0.3],
      [28.3, 0, 0],
      [0, 0, -20],
      0.6,
    );
  }
  m.use({ m: FLAT, c: [0.42, 0.44, 0.46] });
  for (const x of [-1.45, 1.45]) {
    m.pipe(
      [
        [x, 0, 0.35],
        [x, 0.86, 0.35],
        [x, 0.86 + N * H, -N * G + 0.35],
        [x, 0.86 + N * H, -N * G - 1.6],
        [x, N * H, -N * G - 1.6],
      ],
      0.022,
      12,
    );
    m.pipe(
      [
        [x, 0.45, 0.35],
        [x, 0.45 + N * H, -N * G + 0.35],
      ],
      0.013,
      10,
    );
    for (const k of [2, 5, 8])
      m.rod([x, k * H + H, -k * G - 0.14], [x, 0.86 + ((k * G + 0.49) / G) * H, -k * G - 0.14], 0.016, 0.016, 10, 4);
  }
  m.cast = m.i.length;
  const back = new Mesh();
  backdrop(back, zt - 6, 400);
  m.merge(back, [0, N * H - 0.05, 0]);
  return m;
};
const street = (): Mesh => {
  const m = new Mesh(),
    r = rng(77);
  m.use({ t: 'asphalt', c: [1.1, 1.1, 1.1] }).ground(0, 34, 260, 1.1);
  const side = (x0: number, x1: number): void => {
    m.use({ t: 'pave' }).box([(x0 + x1) / 2, 0.07, 0], [Math.abs(x1 - x0) / 2, 0.075, 60], undefined, 1.2);
  };
  side(5, 8.6);
  side(-5, -8.6);
  m.use({ m: FLAT, c: [0.72, 0.72, 0.7] });
  for (let z = -57; z < 57; z += 6) m.box([0, 0.012, z], [0.09, 0.004, 1.6], undefined, 1);
  for (let k = 0; k < 9; k++) m.box([-4.2 + k * 1.05, 0.012, 8.4], [0.26, 0.004, 1.9], undefined, 1);
  const tower = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    t: 'brick' | 'conc' | 'plaster',
    c: V3,
  ): void => {
    const g: V3 = [0.09, 0.115, 0.14],
      fl = 3.4,
      nf = Math.floor(h / fl);
    m.use({ t, c }).box([x, h / 2, z], [w / 2, h / 2, d / 2], undefined, 1.4);
    /* 屋上の立ち上がりと塔屋 */
    for (const [a, b, e, f] of [
      [0, d / 2, w / 2, 0.15],
      [0, -d / 2, w / 2, 0.15],
      [w / 2, 0, 0.15, d / 2],
      [-w / 2, 0, 0.15, d / 2],
    ])
      m.box([x + a, h + 0.45, z + b], [e, 0.45, f], undefined, 1.5);
    m.box([x + w * 0.12, h + 1.3, z - d * 0.1], [w * 0.17, 1.3, d * 0.2], undefined, 1.5);
    const face = (o: V3, u: V3, n: V3, L: number): void => {
      const cols = Math.max(2, Math.round(L / 2.5)),
        p = L / cols;
      for (let f = 0; f < nf; f++)
        for (let k = 0; k < cols; k++) {
          const q = add(o, add(mul(u, -L / 2 + (k + 0.5) * p), [0, f * fl + (f ? 1.95 : 1.5), 0]));
          m.use({ m: FLAT, c: g }).box(add(q, mul(n, 0.02)), [p * 0.32, f ? 0.95 : 1.35, 0.04], [u, [0, 1, 0], n], 3);
          m.use({ t, c: mul(c, 1.08) }).box(
            add(q, add(mul(n, 0.12), [0, f ? -1.02 : 1.45, 0])),
            [p * 0.38, 0.07, 0.16],
            [u, [0, 1, 0], n],
            3,
          );
        }
    };
    face([x + w / 2, 0, z], [0, 0, -1], [1, 0, 0], d);
    face([x - w / 2, 0, z], [0, 0, 1], [-1, 0, 0], d);
    face([x, 0, z + d / 2], [1, 0, 0], [0, 0, 1], w);
  };
  const L: ['brick' | 'conc' | 'plaster', V3][] = [
    ['brick', [1.1, 1.05, 1]],
    ['conc', [1.15, 1.12, 1.05]],
    ['plaster', [1.25, 1.15, 0.98]],
    ['conc', [0.8, 0.86, 0.92]],
  ];
  for (const s of [-1, 1]) {
    let z = -56;
    for (let k = 0; z < 26; k++) {
      const d = 9 + r() * 6,
        h = 13 + Math.floor(r() * 5) * 3.4 + (k % 3 === 1 ? 9 : 0),
        [t, c] = L[Math.floor(r() * 4)];
      tower(s * (8.6 + 6), z + d / 2, 12, d, h, t, c);
      z += d + (k % 2 ? 3.2 : 0.5);
    }
  }
  /* 街灯と街路樹 */
  for (const s of [-1, 1])
    for (let z = -46; z < 22; z += 17) {
      m.use({ m: FLAT, c: [0.16, 0.18, 0.18] });
      m.pipe(
        [
          [s * 5.5, 0, z],
          [s * 5.5, 6.4, z],
          [s * 3.7, 6.7, z],
        ],
        0.07,
        8,
      );
      m.box([s * 3.4, 6.68, z], [0.42, 0.06, 0.14], undefined, 1);
      leafyTree(m, [s * 6.3, 0.1, z + 8.5], 90 + Math.round(z) * s, 2.7, 520, 0.11, 0.42);
    }
  /* 車 */
  const car = (x: number, z: number, c: V3, f: number): void => {
    m.use({ m: FLAT, c }).box([x, 0.62, z], [0.88, 0.32, 2.15], undefined, 0.6);
    m.box([x, 1.06, z - 0.15 * f], [0.74, 0.16, 1.2], undefined, 0.6);
    m.box([x, 1.36, z - 0.2 * f], [0.68, 0.06, 0.95], undefined, 0.6);
    m.use({ m: FLAT, c: [0.05, 0.06, 0.075] }).box([x, 1.14, z - 0.17 * f], [0.755, 0.17, 1.08], undefined, 0.6);
    for (const a of [-0.8, 0.8])
      for (const b of [-1.35, 1.35]) m.rod([x + a - 0.11, 0.33, z + b], [x + a + 0.11, 0.33, z + b], 0.33, 0.33, 18);
  };
  car(2.2, -4, [0.55, 0.09, 0.06], 1);
  car(-2.3, -17, [0.62, 0.64, 0.66], -1);
  car(2.3, -26, [0.08, 0.16, 0.3], 1);
  return m;
};
const LAMP: V3 = [0, 1.72, 0];
const room = (): Mesh => {
  const m = new Mesh();
  m.use({ t: 'floor' }).patch([-2.6, 0, 2.6], [5.2, 0, 0], [0, 0, -4.6], 0.07);
  m.use({ t: 'plaster', c: [1.45, 1.35, 1.18] });
  m.patch([-2.6, 0, -2], [5.2, 0, 0], [0, 2.6, 0], 0.09);
  m.patch([-2.6, 0, 2.6], [0, 0, -4.6], [0, 2.6, 0], 0.09);
  m.use({ m: FLAT, c: WHITE });
  m.box([0, 0.05, -1.99], [2.6, 0.05, 0.012], undefined, 0.12);
  m.box([-2.59, 0.05, 0.3], [0.012, 0.05, 2.3], undefined, 0.12);
  /* 机と椅子 */
  m.use({ t: 'wood', c: [0.92, 0.86, 0.78] }).box([0, 0.72, 0], [0.72, 0.017, 0.43], undefined, 0.05);
  for (const x of [-0.64, 0.64])
    for (const z of [-0.35, 0.35]) m.beam([x, 0, z], [x, 0.705, z], 0.045, 0.045, [0, 0, 1], 0.08);
  for (const z of [-0.35, 0.35]) m.beam([-0.64, 0.67, z], [0.64, 0.67, z], 0.02, 0.06, [0, 1, 0], 0.1);
  chair(m, [-0.95, 0, 0.62], 2.35, [0.9, 0.82, 0.72]);
  chair(m, [0.38, 0, -0.78], 0.1, [0.9, 0.82, 0.72]);
  chair(m, [1.12, 0, 0.35], -1.45, [0.9, 0.82, 0.72]);
  /* 机の上 */
  m.use({ m: FLAT, c: [0.82, 0.81, 0.78] }).lathe(
    [-0.28, 0.737, 0.08],
    [
      [0, 0],
      [0.028, 0],
      [0.04, 0.09],
      [0.036, 0.09],
      [0.026, 0.01],
      [0, 0.01],
    ],
    28,
  );
  m.use({ m: FLAT, c: [0.2, 0.33, 0.36] }).lathe(
    [0.3, 0.737, -0.12],
    [
      [0, 0],
      [0.05, 0],
      [0.075, 0.06],
      [0.06, 0.14],
      [0.026, 0.19],
      [0.03, 0.23],
      [0.022, 0.23],
      [0, 0.12],
    ],
    32,
  );
  const r = rng(3);
  for (let k = 0; k < 15; k++) {
    const a = r() * 6.28,
      s = 0.35 + r() * 0.5,
      top: V3 = [0.3 + Math.cos(a) * 0.14 * s, 0.737 + 0.34 + r() * 0.12, -0.12 + Math.sin(a) * 0.14 * s];
    m.use({ m: FLAT, c: [0.1, 0.2, 0.06] }).rod([0.3, 0.92, -0.12], top, 0.0022, 0.0018, 5, 2, false);
    for (let j = 0; j < 6; j++) {
      const b = r() * 6.28;
      m.use({ m: LEAF, c: [0.12, 0.3 + r() * 0.1, 0.07] }).leaf(
        lerp3([0.3, 0.92, -0.12], top, 0.35 + j * 0.13),
        [Math.cos(b), 0.4, Math.sin(b)],
        [0, 1, 0],
        0.055 + r() * 0.02,
      );
    }
  }
  m.use({ m: FLAT, c: [0.5, 0.12, 0.08] }).box(
    [-0.02, 0.752, 0.22],
    [0.1, 0.014, 0.075],
    [
      [0.94, 0, 0.34],
      [0, 1, 0],
      [-0.34, 0, 0.94],
    ],
    0.05,
  );
  /* 電球と笠 */
  m.use({ m: GLOW, c: [1, 0.86, 0.6] }).ball([LAMP[0], LAMP[1] + 0.02, LAMP[2]], 0.035, 20, 12);
  m.use({ m: FLAT, c: [0.1, 0.14, 0.13] }).lathe(
    [LAMP[0], LAMP[1], LAMP[2]],
    [
      [0.2, -0.015],
      [0.195, 0.0],
      [0.11, 0.115],
      [0.035, 0.16],
      [0.02, 0.2],
    ],
    40,
  );
  m.rod([LAMP[0], LAMP[1] + 0.18, LAMP[2]], [LAMP[0], 3.2, LAMP[2]], 0.004, 0.004, 6);
  return m;
};
const twigs = (): Mesh => {
  const m = new Mesh(),
    r = rng(41);
  m.use({ t: 'pave' }).ground(0, 3.6, 40, 0.1, [0, 0.5]);
  m.use({ t: 'plaster', c: [1.5, 1.42, 1.28] }).patch([-7, 0, -1.5], [14, 0, 0], [0, 4.2, 0], 0.11);
  m.use({ t: 'conc', c: [0.9, 0.88, 0.84] }).box([0, 0.11, -1.47], [7, 0.11, 0.05], undefined, 0.15);
  m.use({ t: 'bark', c: [0.8, 0.76, 0.72] });
  m.rod([0.75, -0.05, -0.15], [0.72, 0.75, -0.18], 0.07, 0.052, 14, 5, false);
  for (let k = 0; k < 6; k++) {
    const a = 0.4 + k * 1.05;
    branch(
      m,
      r,
      [0.72, 0.62 + k * 0.025, -0.18],
      [Math.cos(a) * 0.8, 1.25, Math.sin(a) * 0.45],
      1.02,
      0.029,
      4,
      0.72,
      () => undefined,
      0.1,
    );
  }
  return m;
};
const evening = (): Mesh => {
  const m = new Mesh();
  m.use({ t: 'grass', c: [1.0, 1.08, 0.82] }).ground(0, 9, 160, 0.22, [0, 0], 0.13);
  m.use({ t: 'soil', c: [1.5, 1.38, 1.2] }).patch([-14, 0.012, 2.6], [28, 0, 0], [0, 0, -2.2], 0.25);
  leafyTree(m, [-3.7, 0, -4.4], 15, 2.5, 2600, 0.15, 0.17);
  leafyTree(m, [3.2, 0, -5.4], 16, 2.9, 2600, 0.16, 0.17);
  bench(m, [0.2, 0, -0.55], 0.06);
  m.use({ t: 'wood', c: [0.62, 0.55, 0.48] });
  for (let x = -9; x <= 9; x += 1.5) m.beam([x, 0, -2.2], [x, 1.02, -2.2], 0.09, 0.09, [0, 0, 1], 0.12);
  for (const y of [0.45, 0.85]) m.beam([-9, y, -2.2], [9, y, -2.2], 0.09, 0.03, [0, 0, 1], 0.2);
  m.use({ m: FLAT, c: [0.72, 0.13, 0.07] }).ball([1.75, 0.12, 0.3], 0.12, 24, 14);
  backdrop(m, -15, 500, 20);
  return m;
};

const sun = (el: number, az: number, at: V3, cover: number, depth: number): LightDef => ({
  kind: 'sun',
  el,
  az,
  at,
  cover,
  near: 0,
  far: depth,
});
export const SCENES: readonly Scene[] = [
  {
    id: 'chair',
    name: '椅子',
    note: '床に接する細い脚',
    build: chairs,
    sky: { c: [0, 0.4, 0], r: 2.6 },
    light: sun(42, 128, [0.12, 0.3, -0.05], 2.5, 5),
    look: { ...DAY, sat: 0.74 },
    cam: { at: [0.06, 0.29, 0.02], yaw: 0.12, pitch: 0.46, dist: 3.1, fov: 30 },
    n: 256,
    size: 0.53,
  },
  {
    id: 'leaves',
    name: '木漏れ日',
    note: '葉のすき間から届く光',
    build: komorebi,
    sky: { c: [0, 2, -1], r: 8 },
    light: sun(58, 152, [0.2, 1.6, -0.6], 13, 18),
    look: { ...DAY, amb: 0.52, exp: 0.68, fogD: 50, sat: 0.76 },
    cam: { at: [0.35, 0.62, -0.5], yaw: 0.2, pitch: 0.3, dist: 6.4, fov: 34 },
    n: 512,
    size: 0.53,
  },
  {
    id: 'fence',
    name: '柵',
    note: '等間隔に並ぶ細い棒',
    build: fence,
    sky: { c: [0, 0.4, 0], r: 6 },
    light: sun(36, 158, [0, 0.4, 0.2], 7.6, 12),
    look: { ...DAY, sat: 0.74 },
    cam: { at: [0, 0.36, -0.2], yaw: 0.42, pitch: 0.36, dist: 4.4, fov: 36 },
    n: 512,
    size: 0.53,
  },
  {
    id: 'stairs',
    name: '階段',
    note: '水平な面と垂直な面',
    build: stairs,
    sky: { c: [0, 0.8, -1], r: 5 },
    light: sun(38, 62, [0, 0.8, -1.2], 7.4, 12),
    look: { ...DAY, sat: 0.72 },
    cam: { at: [0.05, 0.72, -0.85], yaw: -0.42, pitch: 0.34, dist: 5.9, fov: 36 },
    n: 512,
    size: 0.53,
  },
  {
    id: 'street',
    name: '街路',
    note: '広い範囲を収めた 1 枚のシャドウマップ',
    build: street,
    sky: { c: [0, 10, -15], r: 50 },
    light: sun(56, 148, [0, 8, -16], 92, 120),
    look: { ...DAY, fogD: 190, amb: 0.8, exp: 0.78, sat: 0.84 },
    cam: { at: [0.6, 5.2, -12], yaw: 0.2, pitch: 0.24, dist: 33, fov: 40 },
    n: 1024,
    size: 0.53,
    reach: 160,
  },
  {
    id: 'room',
    name: '部屋の電球',
    note: '近い光源から広がる影',
    build: room,
    sky: { c: [0, 1.1, 0.4], r: 3.6 },
    light: {
      kind: 'spot',
      pos: [LAMP[0], LAMP[1] - 0.012, LAMP[2]],
      at: [LAMP[0], 0, LAMP[2]],
      fov: 128,
      near: 0.12,
      far: 5.2,
    },
    look: {
      sun: [1.25, 0.9, 0.5],
      sky: [0.3, 0.34, 0.46],
      gnd: [0.36, 0.25, 0.15],
      fog: [0.03, 0.035, 0.045],
      fogD: 60,
      amb: 0.3,
      exp: 0.85,
      cut: [0.3, 0.56],
      sat: 0.7,
    },
    cam: { at: [-0.08, 0.72, 0], yaw: 0.52, pitch: 0.36, dist: 4.5, fov: 36 },
    n: 512,
    size: 6,
  },
  {
    id: 'twigs',
    name: '細い枝',
    note: '画素より細い物',
    build: twigs,
    sky: { c: [0, 1, 0], r: 4 },
    light: sun(34, 22, [0.3, 1.2, -0.7], 6.4, 11),
    look: { ...DAY, sat: 0.9 },
    cam: { at: [-0.1, 1.18, -0.75], yaw: -0.3, pitch: 0.12, dist: 5.2, fov: 34 },
    n: 512,
    size: 0.53,
  },
  {
    id: 'evening',
    name: '夕方',
    note: '低い太陽と長い影',
    build: evening,
    sky: { c: [0, 1.5, -1], r: 9 },
    light: sun(11, 214, [0, 0.9, -0.6], 17, 34),
    look: {
      sun: [3.9, 2.35, 1.15],
      sky: [0.5, 0.56, 0.78],
      gnd: [0.3, 0.25, 0.2],
      fog: [0.86, 0.68, 0.52],
      fogD: 60,
      amb: 0.52,
      exp: 0.72,
      sat: 0.7,
    },
    cam: { at: [0.1, 0.42, -0.4], yaw: 0.1, pitch: 0.27, dist: 6.6, fov: 36 },
    n: 512,
    size: 0.53,
  },
];
