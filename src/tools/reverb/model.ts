/**
 * 部屋の 3D モデル（DOM に依存しない）: 寸法・面の材料と部屋の例から、床・壁・家具の立体を組む。
 * 家具は実物の大きさのまま置き、部屋が広がれば数を増やし、入らなければ置かない。計算には入れない
 */
import { type Face, OPEN, type Room, type Vec3 } from './room';
import { type RGB, Solid, T } from './solid';

/** 面ごとの、図に見せる壁の高さ [m] */
export type Walls = Readonly<Record<'w' | 'e' | 's' | 'n', number>>;

const C = {
  slab: [0.5, 0.5, 0.5],
  cut: [0.36, 0.38, 0.41],
  wood: [0.72, 0.57, 0.41],
  wood2: [0.55, 0.41, 0.29],
  dark: [0.2, 0.21, 0.23],
  metal: [0.62, 0.65, 0.68],
  white: [0.86, 0.86, 0.84],
  green: [0.42, 0.55, 0.38],
  green2: [0.34, 0.47, 0.33],
  cloth: [0.5, 0.57, 0.62],
  cloth2: [0.42, 0.49, 0.55],
  rug: [0.66, 0.6, 0.55],
  board: [0.2, 0.33, 0.27],
  water: [0.62, 0.74, 0.77],
  seat: [0.52, 0.3, 0.27],
  pot: [0.66, 0.46, 0.36],
  sky: [0.72, 0.8, 0.86],
} satisfies Record<string, RGB>;

/** 材料の色と柄。kind は部屋の例で、同じコンクリートでも浴室はタイル、教会のれんがは石積みに見せる */
function skin(m: string, kind: string): { c: RGB; t: number } {
  if (m === 'concrete')
    return kind === 'bath' ? { c: [0.82, 0.84, 0.84], t: T.tile } : { c: [0.68, 0.68, 0.67], t: T.concrete };
  if (m === 'brick')
    return kind === 'church' ? { c: [0.77, 0.73, 0.66], t: T.stone } : { c: [0.74, 0.62, 0.55], t: T.brick };
  if (m === 'gypsum') return { c: [0.84, 0.83, 0.8], t: T.gypsum };
  if (m === 'woodfloor') return { c: [0.76, 0.64, 0.5], t: T.planks };
  if (m === 'woodpanel') return { c: [0.7, 0.54, 0.38], t: T.panels };
  if (m === 'glass') return { c: C.sky, t: T.glow };
  if (m === 'carpet') return { c: [0.55, 0.52, 0.56], t: T.carpet };
  if (m === 'curtain') return { c: [0.7, 0.62, 0.55], t: T.weave };
  if (m === 'panel') return { c: [0.72, 0.73, 0.7], t: T.absorb };
  if (m === 'audience')
    return kind === 'church' ? { c: [0.74, 0.7, 0.62], t: T.plain } : { c: [0.6, 0.5, 0.42], t: T.planks };
  return { c: [0.83, 0.81, 0.75], t: T.plain };
}

/** やまびこの建物の奥行き [m]。狭い範囲では、範囲より大きく見えないように薄くする */
export const depthOf = (r: Room): number => Math.min(6, Math.max(1.2, 0.3 * r.dim[0]));

/** 音源（無指向性の 12 面体のスピーカーと三脚）と聞き手（人の駒）。s は実物の大きさに対する倍率、cs・cr は色 */
export function figures(r: Room, s: number, [cs, cr]: readonly [RGB, RGB]): Solid {
  const m = new Solid();
  const [x, y, z] = r.src,
    R = 0.15 * s,
    p = (1 + Math.sqrt(5)) / 2;
  /* 正 12 面体: 面の中心は正 20 面体の頂点の向き */
  const V: Vec3[] = [];
  for (const a of [-1, 1]) for (const b of [-p, p]) V.push([a, 0, b], [0, b, a], [b, a, 0]);
  const q = 1 / p,
    D: Vec3[] = [];
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      for (const c of [-1, 1]) D.push([a, b, c]);
      D.push([0, a * q, b * p], [a * q, b * p, 0], [a * p, 0, b * q]);
    }
  for (const n of V) {
    const l = Math.hypot(...n),
      u: Vec3 = [n[0] / l, n[1] / l, n[2] / l],
      /* 向きに近い 5 つの頂点を角度の順に並べる */
      near = [...D]
        .sort((a, b) => b[0] * u[0] + b[1] * u[1] + b[2] * u[2] - (a[0] * u[0] + a[1] * u[1] + a[2] * u[2]))
        .slice(0, 5),
      e: Vec3 = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1],
      a1: Vec3 = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]],
      a2: Vec3 = [u[1] * a1[2] - u[2] * a1[1], u[2] * a1[0] - u[0] * a1[2], u[0] * a1[1] - u[1] * a1[0]],
      ang = (w: Vec3) =>
        Math.atan2(w[0] * a2[0] + w[1] * a2[1] + w[2] * a2[2], w[0] * a1[0] + w[1] * a1[1] + w[2] * a1[2]),
      k = R / Math.sqrt(3),
      ring = near.sort((a, b) => ang(a) - ang(b)).map((w): Vec3 => [x + w[0] * k, y + w[1] * k, z + w[2] * k]);
    for (let i = 1; i < 4; i++) m.tri(ring[0], ring[i], ring[i + 1], cs, T.mark);
    /* 振動板 */
    const cc: Vec3 = [x + u[0] * R * 0.81, y + u[1] * R * 0.81, z + u[2] * R * 0.81],
      dsk = (i: number): Vec3 => {
        const t = (i / 12) * 2 * Math.PI,
          w = 0.34 * R,
          la = Math.hypot(...a1),
          lb = Math.hypot(...a2);
        return [0, 1, 2].map(
          (j) => cc[j] + w * ((a1[j] / la) * Math.cos(t) + (a2[j] / lb) * Math.sin(t)),
        ) as unknown as Vec3;
      };
    for (let i = 0; i < 12; i++) m.tri(cc, dsk(i), dsk(i + 1), C.dark);
  }
  const b = Math.max(0.05, z - R),
    j = Math.min(0.45 * s, 0.6 * b);
  m.rod([x, y, j * 0.6], [x, y, b], 0.016 * s, C.metal);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 2 * Math.PI + 0.5;
    m.rod([x, y, j], [x + 0.6 * j * Math.cos(a), y + 0.6 * j * Math.sin(a), 0], 0.012 * s, C.metal);
  }
  const [u, v, w] = r.rcv,
    h = 0.115 * s,
    /* 背より高い所では、台に載せる */
    f = Math.max(0, w - 1.75 * s),
    t = w - f;
  if (f > 0)
    m.lathe(
      u,
      v,
      [
        [0.2 * s, 0],
        [0.2 * s, 0.05 * s],
        [0.07 * s, 0.1 * s],
        [0.07 * s, f - 0.04 * s],
        [0.24 * s, f - 0.03 * s],
        [0.24 * s, f],
        [0, f],
      ],
      C.metal,
      16,
    );
  m.lathe(
    u,
    v,
    [
      [0.15 * s, f],
      [0.15 * s, f + 0.03 * s],
      [0.14 * s, f + 0.45 * t],
      [0.145 * s, Math.max(f + 0.5 * t, w - 0.34 * s)],
      [0.05 * s, w - 0.9 * h],
    ],
    cr,
    20,
    T.mark,
  );
  m.ball(u, v, w, h, cr, 18, 12, 1, T.mark);
  return m;
}

/** 部屋の 3D モデル。音源と聞き手は figures で別に組む */
export function buildRoom(r: Room, kind: string, walls: Walls): Solid {
  const m = new Solid(),
    [Lx, Ly] = r.dim,
    size = Math.sqrt(Lx * Ly),
    th = Math.min(1.2, Math.max(0.06, 0.022 * size)),
    has = (f: Face) => r.mat[f] !== OPEN,
    fenced = has('w') || has('s') || has('n'),
    outdoor = !fenced || kind === 'open' || kind === 'yamabiko';

  /* 床 */
  const fl = skin(r.mat.f, kind);
  if (outdoor) {
    /* 屋外は地面が図の外まで続く。範囲の中だけ舗装にする */
    const g = 6 * Math.max(Lx, Ly) + 2 * Math.max(r.src[2], r.rcv[2], walls.e) + 20;
    m.quad(
      [-g, -g, -0.06],
      [Lx + g, -g, -0.06],
      [Lx + g, Ly + g, -0.06],
      [-g, Ly + g, -0.06],
      [0.52, 0.58, 0.44],
      T.grass,
    );
    const e = fenced ? th : 0;
    if (has('f')) m.box(-e, Lx + e, -e, Ly + e, -0.05, 0, fl.c, r.mat.f === 'concrete' ? T.paving : fl.t);
  } else {
    m.box(-th, Lx + th, -th, Ly + th, -1.4 * th, -0.004, C.slab);
    if (has('f')) m.quad([0, 0, 0], [Lx, 0, 0], [Lx, Ly, 0], [0, Ly, 0], fl.c, fl.t);
  }

  /* 壁。角は東西の壁に含める */
  const wall = (f: 'w' | 'e' | 's' | 'n') => {
    const h = walls[f];
    if (!h || !has(f)) return;
    const s = skin(r.mat[f], kind),
      k = r.mat[f],
      ns = f === 'n' || f === 's',
      L = ns ? Lx : Ly,
      /* 壁に沿った u・部屋の内側への出 d・高さ z で箱を置く */
      wb = (u0: number, u1: number, d0: number, d1: number, z0: number, z1: number, c: RGB, t = 0, top = c, tt = t) => {
        if (f === 'n') m.box(u0, u1, Ly - d1, Ly - d0, z0, z1, c, t, top, tt);
        else if (f === 's') m.box(u0, u1, d0, d1, z0, z1, c, t, top, tt);
        else if (f === 'e') m.box(Lx - d1, Lx - d0, u0, u1, z0, z1, c, t, top, tt);
        else m.box(d0, d1, u0, u1, z0, z1, c, t, top, tt);
      },
      a = ns ? -th : 0,
      b = ns ? L + th : L;
    if (kind === 'yamabiko' && f === 'e') {
      /* 建物: 厚みのある箱と、階ごとの窓。屋上の設備と入口は、入る広さのときだけ置く */
      const D = depthOf(r),
        door = Ly / 2,
        gate = Ly > 5 && h > 3;
      m.box(Lx, Lx + D, 0, Ly, 0, h, s.c, s.t, [0.6, 0.6, 0.6], T.plain);
      m.box(Lx + D - 0.3, Lx + D, 0, Ly, h, h + 0.5, C.cut);
      m.box(Lx, Lx + 0.3, 0, Ly, h, h + 0.5, C.cut);
      m.box(Lx, Lx + D, 0, 0.3, h, h + 0.5, C.cut);
      m.box(Lx, Lx + D, Ly - 0.3, Ly, h, h + 0.5, C.cut);
      if (D > 5 && Ly > 15) {
        m.box(Lx + 2, Lx + 4.4, Ly * 0.7, Ly * 0.7 + 4, h, h + 2, C.white);
        for (let i = 0; i < 3; i++)
          m.box(Lx + 2.2, Lx + 3.6, Ly * 0.2 + i * 2.6, Ly * 0.2 + i * 2.6 + 1.6, h, h + 1, C.metal);
      }
      if (gate) {
        m.box(Lx - 0.05, Lx, door - 1.4, door + 1.4, 0, 2.5, [0.36, 0.44, 0.5]);
        for (const y of [-1.4, -0.05, 1.3]) m.box(Lx - 0.1, Lx, door + y, door + y + 0.1, 0, 2.5, C.white);
        m.box(Lx - 1.2, Lx, door - 1.8, door + 1.8, 2.6, 2.8, C.white);
      }
      const fh = 3.3;
      for (let z = 1.2; z + 1.7 < h; z += fh)
        for (let y = 1.4; y + 2.4 < Ly; y += 3.6) {
          if (gate && z < 2 && Math.abs(y + 1.1 - door) < 3) continue;
          m.box(Lx - 0.12, Lx, y - 0.12, y + 2.32, z - 0.12, z, C.white);
          m.quad(
            [Lx - 0.03, y + 2.2, z],
            [Lx - 0.03, y, z],
            [Lx - 0.03, y, z + 1.6],
            [Lx - 0.03, y + 2.2, z + 1.6],
            [0.36, 0.44, 0.5],
            T.glow,
          );
          m.box(Lx - 0.08, Lx, y + 1.05, y + 1.15, z, z + 1.6, C.white);
        }
      return;
    }
    if (k === 'glass') {
      /* 窓: 細い枠と、外の光が入るガラス */
      const fw = Math.min(0.06, 0.02 * L + 0.02),
        n = Math.max(2, Math.round(L / Math.max(1.4, L / 14)));
      wb(a, b, -th, -0.02, 0, h, s.c, T.glow, C.cut, T.plain);
      const top = h - fw;
      for (let i = 0; i <= n; i++) {
        const u = (i / n) * L;
        wb(Math.max(0, u - fw), Math.min(L, u + fw), -0.02, 0.05, 0, h, C.white);
      }
      for (const z of [0, Math.min(0.9, 0.3 * h), Math.min(2.1, 0.72 * h), top])
        if (z <= top) wb(0, L, -0.02, 0.05, z, z + fw, C.white);
      return;
    }
    if (k === 'curtain') {
      wb(a, b, -th, 0, 0, h, C.white, T.plain, C.cut, T.plain);
      const p = Math.max(0.22, L / 60),
        n = Math.round(L / p) * 8,
        q = (i: number, z: number): Vec3 => {
          const u = (i / n) * L,
            d = 0.35 * p * (1 + Math.cos((2 * Math.PI * i) / 8)) + 0.02;
          return f === 'n' ? [u, Ly - d, z] : f === 's' ? [u, d, z] : f === 'e' ? [Lx - d, u, z] : [d, u, z];
        };
      for (let i = 0; i < n; i++) m.quad(q(i, 0.03), q(i + 1, 0.03), q(i + 1, h - 0.06), q(i, h - 0.06), s.c, s.t);
      if (h > 1.5) wb(0, L, 0.0, 0.08, h - 0.07, h - 0.03, C.wood2);
      return;
    }
    wb(a, b, -th, 0, 0, h, s.c, s.t, C.cut, T.plain);
    if ((k === 'hard' || k === 'gypsum') && h > 0.4) wb(0, L, 0, 0.02, 0, 0.09, C.wood2);
    if (k === 'audience')
      for (let u = 0.5; u < L; u += 1)
        for (let z = 0.6; z < h - 0.3; z += 1) wb(u - 0.2, u + 0.2, 0, 0.25, z, z + 0.4, C.seat);
  };
  for (const f of ['w', 'e', 's', 'n'] as const) wall(f);

  if (!outdoor || kind === 'open' || kind === 'yamabiko') furnish(m, r, kind, walls);
  else if (r.mat.f === 'audience') seats(m, r, 0.6, Ly - 0.4, false);
  return m;
}

/** 人の駒 */
function pawn(m: Solid, x: number, y: number, z: number, head: number, c: RGB, n = 12): void {
  const h = 0.11,
    b = head - h;
  m.lathe(
    x,
    y,
    [
      [0.17, z],
      [0.17, z + 0.03],
      [0.13, z + 0.5 * (b - z)],
      [0.14, z + 0.75 * (b - z)],
      [0.05, b],
    ],
    c,
    n,
  );
  m.ball(x, y, head, h, c, n, n > 8 ? 8 : 5);
}

/** 客席: 椅子の列と人。通路を空ける */
function seats(m: Solid, r: Room, y0: number, y1: number, pew: boolean): void {
  const [Lx, Ly] = r.dim,
    pitch = Math.max(pew ? 1.3 : 1.15, Math.max(Lx, Ly) / 40),
    aisle = Math.min(1.1, 0.07 * Lx),
    edge = Math.min(1.2, 0.08 * Lx),
    blocks: [number, number][] =
      Lx > 14 && !pew
        ? [
            [edge, Lx * 0.28 - aisle],
            [Lx * 0.28 + aisle * 0.2, Lx * 0.72 - aisle * 0.2],
            [Lx * 0.72 + aisle, Lx - edge],
          ]
        : [
            [edge, Lx / 2 - aisle],
            [Lx / 2 + aisle, Lx - edge],
          ];
  /* 広い部屋では人の割合を減らし、寸法を動かす間に組み立てが遅れない数に収める */
  const places = (Math.floor((y1 - y0) / pitch) + 1) * blocks.reduce((q, [a, b]) => q + Math.max(0, b - a) / 0.62, 0),
    full = Math.min(0.5, 450 / Math.max(1, places));
  let s = 7;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const wear: RGB[] = [
    [0.44, 0.47, 0.52],
    [0.56, 0.52, 0.48],
    [0.4, 0.45, 0.42],
    [0.6, 0.58, 0.55],
  ];
  for (let y = y0; y + 0.9 < y1; y += pitch)
    for (const [a, b] of blocks) {
      if (b - a < 0.6) continue;
      const c = pew ? C.wood2 : C.seat;
      m.box(a, b, y + 0.12, y + 0.55, pew ? 0.36 : 0.2, 0.45, c);
      m.box(a, b, y, y + 0.1, 0.05, 0.92, c);
      const n = Math.floor((b - a) / 0.62);
      for (let i = 0; i < n; i++)
        if (rnd() < full) {
          const x = a + ((i + 0.5) / n) * (b - a),
            c = wear[Math.floor(rnd() * 4)];
          m.avoid(x, y + 0.33, 0.8, () => pawn(m, x, y + 0.33, 0.45, 1.2, c, 7));
        }
    }
}

function furnish(m: Solid, r: Room, kind: string, walls: Walls): void {
  const [Lx, Ly, Lz] = r.dim,
    hn = r.mat.n === OPEN ? 0 : walls.n,
    he = r.mat.e === OPEN ? 0 : walls.e,
    crowd = r.mat.f === 'audience';
  if (kind === 'living') {
    if (Lx < 2.6 || Ly < 2.4) return;
    const cx = Lx * 0.5,
      cy = Ly * 0.5;
    /* 敷物・低い机・ソファ・テレビ台・本棚・鉢植え */
    m.box(cx - 0.95, cx + 0.95, cy - 0.75, cy + 0.75, 0, 0.02, C.rug, T.carpet);
    m.box(cx - 0.35, cx + 0.35, cy - 0.5, cy + 0.5, 0.34, 0.39, C.wood);
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        m.box(
          cx + a * 0.3 - 0.025,
          cx + a * 0.3 + 0.025,
          cy + b * 0.45 - 0.025,
          cy + b * 0.45 + 0.025,
          0,
          0.34,
          C.wood2,
        );
    const sx = Lx - 0.95,
      sy = Math.max(0.3, cy - 0.95);
    m.box(sx, Lx - 0.08, sy, sy + 1.9, 0.08, 0.26, C.cloth2);
    m.box(sx, Lx - 0.3, sy + 0.17, sy + 0.94, 0.26, 0.42, C.cloth);
    m.box(sx, Lx - 0.3, sy + 0.96, sy + 1.73, 0.26, 0.42, C.cloth);
    m.box(Lx - 0.3, Lx - 0.08, sy, sy + 1.9, 0.26, 0.82, C.cloth2);
    for (const y of [sy, sy + 1.75]) m.box(sx, Lx - 0.3, y, y + 0.15, 0.26, 0.58, C.cloth2);
    m.box(0.08, 0.46, cy - 0.8, cy + 0.8, 0.05, 0.4, C.wood2, 0, C.wood);
    m.box(0.2, 0.25, cy - 0.55, cy + 0.55, 0.47, 1.1, C.dark);
    m.box(0.16, 0.3, cy - 0.15, cy + 0.15, 0.4, 0.47, C.dark);
    if (sy + 1.9 + 1.2 < Ly + 0.4) {
      const y0 = Ly - 0.95,
        x0 = Lx - 0.34,
        top = Math.min(1.8, 0.8 * Lz);
      m.box(x0 + 0.3, Lx - 0.02, y0, y0 + 0.75, 0, top, C.wood2);
      m.box(x0, Lx - 0.02, y0, y0 + 0.03, 0, top, C.wood);
      m.box(x0, Lx - 0.02, y0 + 0.72, y0 + 0.75, 0, top, C.wood);
      const bk: RGB[] = [
        [0.55, 0.4, 0.36],
        [0.44, 0.5, 0.56],
        [0.68, 0.62, 0.52],
        [0.42, 0.5, 0.42],
      ];
      for (let z = 0.02, i = 0; z < top; z += (top - 0.05) / 5) {
        m.box(x0, Lx - 0.02, y0, y0 + 0.75, z, z + 0.03, C.wood);
        if (z + 0.3 < top)
          for (let y = y0 + 0.05; y < y0 + 0.66; y += 0.075, i++)
            if (i % 7 !== 5)
              m.box(x0 + 0.05, x0 + 0.28, y, y + 0.06, z + 0.03, z + 0.19 + 0.02 * (i % 3), bk[(i * 5) % 4]);
      }
    }
    plant(m, 0.42, Ly - 0.55, 0.9);
  } else if (kind === 'class') {
    if (Lx < 4 || Ly < 4) return;
    const bw = Math.min(4.2, 0.6 * Lx),
      mx = Lx / 2;
    if (hn > 1.6) {
      const z1 = Math.min(2.1, hn - 0.2);
      m.box(mx - bw / 2 - 0.05, mx + bw / 2 + 0.05, Ly - 0.06, Ly - 0.01, 0.85, z1 + 0.05, C.wood);
      m.box(mx - bw / 2, mx + bw / 2, Ly - 0.08, Ly - 0.05, 0.9, z1, C.board);
      m.box(mx - bw / 2, mx + bw / 2, Ly - 0.16, Ly - 0.05, 0.85, 0.89, C.wood);
      if (hn > 2.6) clock(m, mx + bw * 0.32, Ly - 0.02, 2.45, 0.16);
      /* 掲示板 */
      const x0 = mx + bw / 2 + 0.25;
      if (Lx - x0 > 0.8) {
        m.box(x0, Lx - 0.2, Ly - 0.05, Ly - 0.01, 1, z1, [0.62, 0.52, 0.4]);
        m.box(x0 + 0.12, x0 + 0.42, Ly - 0.06, Ly - 0.05, 1.35, z1 - 0.12, C.white);
        m.box(x0 + 0.52, x0 + 0.82, Ly - 0.06, Ly - 0.05, 1.2, z1 - 0.3, C.white);
      }
    }
    m.box(mx - bw / 2, mx + bw / 2, Ly - 1.25, Ly, 0, 0.14, C.wood, T.planks);
    if (crowd) {
      seats(m, r, 0.5, Ly - 1.7, false);
      return;
    }
    /* 広い部屋では間を空け、机の数を 26 × 26 までにする */
    const px = Math.max(1.3, Lx / 26),
      py = Math.max(1.25, Ly / 26),
      nx = Math.max(1, Math.floor((Lx - 1.2) / px)),
      ny = Math.max(1, Math.floor((Ly - 2.5) / py)),
      ox = (Lx - (nx - 1) * px) / 2;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) desk(m, ox + i * px, 1.15 + j * py);
    m.box(mx + 0.75, mx + 1.65, Ly - 1.05, Ly - 0.6, 0.14, 0.98, C.wood2, 0, C.wood);
  } else if (kind === 'bath') {
    if (Lx < 1.3 || Ly < 1.1) return;
    const x0 = Lx - 0.82,
      w = 0.07,
      h = 0.5;
    m.box(x0, Lx, 0, w, 0, h, C.white);
    m.box(x0, Lx, Ly - w, Ly, 0, h, C.white);
    m.box(x0, x0 + w, w, Ly - w, 0, h, C.white);
    m.box(Lx - w, Lx, w, Ly - w, 0, h, C.white);
    m.box(x0 + w, Lx - w, w, Ly - w, 0.02, 0.4, C.water);
    if (hn > 1.2) {
      const mx = Math.min(0.55, (x0 - 0.1) / 2);
      m.box(mx - 0.2, mx + 0.2, Ly - 0.03, Ly - 0.005, 0.95, Math.min(1.75, hn - 0.1), [0.6, 0.69, 0.73], T.plain);
      m.box(mx - 0.24, mx + 0.24, Ly - 0.12, Ly, 0.76, 0.79, C.white);
      for (const [i, c] of (
        [
          [0.62, 0.68, 0.6],
          [0.75, 0.66, 0.6],
          [0.64, 0.66, 0.72],
        ] as RGB[]
      ).entries())
        m.lathe(
          mx - 0.13 + i * 0.12,
          Ly - 0.06,
          [
            [0.033, 0.79],
            [0.033, 0.93],
            [0.012, 0.95],
            [0, 0.98],
          ],
          c,
          10,
        );
      m.box(mx - 0.12, mx + 0.12, Ly - 0.1, Ly, 0.55, 0.6, C.metal);
      m.rod([mx, Ly - 0.09, 0.56], [mx, Ly - 0.19, 0.52], 0.013, C.metal);
      /* シャワー: ホースと受け */
      m.rod([mx + 0.33, Ly - 0.05, 0.7], [mx + 0.33, Ly - 0.05, Math.min(1.7, hn - 0.15)], 0.012, C.metal);
      m.rod(
        [mx + 0.33, Ly - 0.06, Math.min(1.5, hn - 0.3)],
        [mx + 0.33, Ly - 0.17, Math.min(1.62, hn - 0.18)],
        0.022,
        C.white,
      );
    }
    if (Ly > 1.35) {
      m.lathe(
        0.3,
        0.36,
        [
          [0.13, 0],
          [0.13, 0.02],
          [0.11, 0.24],
          [0.15, 0.25],
          [0.15, 0.28],
          [0, 0.28],
        ],
        [0.6, 0.7, 0.74],
        18,
      );
      m.lathe(
        0.72,
        0.34,
        [
          [0.09, 0],
          [0.13, 0.11],
          [0.115, 0.11],
          [0.08, 0.02],
          [0, 0.02],
        ],
        [0.78, 0.7, 0.5],
        18,
      );
    }
  } else if (kind === 'hall') {
    const sy = Ly * 0.76,
      sh = Math.min(0.7, 0.04 * Ly);
    m.box(0, Lx, sy, Ly, 0, sh, C.wood2, T.panels, C.wood, T.planks);
    if (crowd) seats(m, r, 1, sy - 1.2, false);
    /* 舞台の奥の反射板と、グランドピアノ */
    if (hn > 3)
      for (let i = 0; i < 7; i++) {
        const w = Lx / 7;
        m.box(i * w + 0.12 * w, (i + 1) * w - 0.12 * w, Ly - 0.5, Ly, sh, hn * 0.86, [0.74, 0.59, 0.43], T.panels);
      }
    if (he > 3)
      for (let y = 1.5; y + 2 < sy; y += 4)
        m.box(Lx - 0.35, Lx, y, y + 2.2, 0.6, he * 0.86, [0.74, 0.59, 0.43], T.panels);
    if (Lx > 9 && Ly - sy > 4) piano(m, Lx * 0.5 + 3, sy + (Ly - sy) * 0.55, sh);
  } else if (kind === 'church') {
    if (Lx < 6 || Ly < 10) return;
    const ay = Ly * 0.86;
    for (let i = 0; i < 3; i++)
      m.box(
        Lx * 0.1 + i * 0.6,
        Lx * 0.9 - i * 0.6,
        ay + i * 0.6,
        Ly,
        i * 0.17,
        (i + 1) * 0.17,
        [0.72, 0.69, 0.63],
        T.plain,
      );
    if (crowd) seats(m, r, 1.6, ay - 1.8, true);
    const c = Lx / 2;
    m.box(c - 1.5, c + 1.5, Ly - 3, Ly - 2, 0.51, 1.5, [0.78, 0.75, 0.7]);
    m.box(c - 1.7, c + 1.7, Ly - 3.1, Ly - 1.9, 1.5, 1.62, C.white);
    /* 通路の敷物 */
    m.box(c - 0.7, c + 0.7, 0.5, ay, 0, 0.02, [0.56, 0.34, 0.32], T.carpet);
    if (hn > 5 && Lx > 0.4 * hn) {
      const y = Ly - 0.06;
      m.box(c - 0.14, c + 0.14, y - 0.14, y, 0.28 * hn, 0.54 * hn, C.wood2);
      m.box(c - 0.09 * hn * 0.8, c + 0.09 * hn * 0.8, y - 0.14, y, 0.445 * hn, 0.445 * hn + 0.28, C.wood2);
      rose(m, c, y, 0.76 * hn, 0.13 * hn);
      for (const s of [-1, 1]) arch((u, z) => [c + s * Lx * 0.3 + u, y, z], 0.055 * Lx, 0.3 * hn, 0.62 * hn, m);
    }
    if (he > 5) {
      const n = Math.max(2, Math.round(Ly / 7)),
        p = Ly / n;
      for (let i = 0; i < n; i++) {
        if (i) m.box(Lx - 0.5, Lx, i * p - 0.45, i * p + 0.45, 0, he, [0.8, 0.76, 0.69], T.stone, C.cut, T.plain);
        arch((u, z) => [Lx - 0.06, (i + 0.5) * p - u, z], 0.17 * p, 0.32 * he, 0.68 * he, m);
      }
    }
  } else if (kind === 'tunnel') {
    if (he > 2.2) {
      for (let y = 2; y + 1.2 < Ly; y += 5)
        m.box(Lx - 0.1, Lx, y, y + 1.4, he - 0.35, he - 0.22, [0.96, 0.95, 0.9], T.lit);
      for (let y = 3.8; y + 1.2 < Ly; y += 10) {
        m.box(Lx - 0.05, Lx, y, y + 1.1, 0.9, 2, C.metal);
        m.box(Lx - 0.06, Lx - 0.04, y + 0.06, y + 1.04, 0.96, 1.94, [0.5, 0.58, 0.62]);
      }
      m.rod([Lx - 0.12, 0.3, 0.8], [Lx - 0.12, Ly - 0.3, 0.8], 0.035, C.metal);
    }
    for (let y = 0.6; y + 1.6 < Ly; y += 3.2) m.box(Lx / 2 - 0.05, Lx / 2 + 0.05, y, y + 1.6, 0, 0.012, C.white);
  } else {
    /* 屋外: 範囲の外の木 */
    let s = 11;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    const g = Math.max(Lx, Ly);
    if (g < 12) return;
    for (let i = 0; i < 64; i++) {
      const x = -0.6 * g + rnd() * (Lx + 1.2 * g),
        y = -0.2 * g + rnd() * (Ly + 1.3 * g),
        k = 1.6 + rnd() * 1.1;
      if (x > -3 && x < Lx + (kind === 'yamabiko' ? 10 : 3) && y > -4 && y < Ly + 3) continue;
      tree(m, x, y, k, i % 2 ? C.green : C.green2);
    }
  }
}

function plant(m: Solid, x: number, y: number, h: number): void {
  m.lathe(
    x,
    y,
    [
      [0.11, 0],
      [0.16, 0.28],
      [0.14, 0.28],
      [0, 0.26],
    ],
    C.pot,
    14,
  );
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4,
      l = h * (0.45 + 0.05 * (i % 5)),
      o = 0.2 + 0.03 * (i % 4),
      c = Math.cos(a),
      s = Math.sin(a),
      b: Vec3 = [x, y, 0.28],
      t: Vec3 = [x + o * c * 1.5, y + o * s * 1.5, 0.28 + l],
      mid: Vec3 = [x + o * c * 0.7, y + o * s * 0.7, 0.28 + 0.72 * l],
      w = 0.055,
      p: Vec3 = [mid[0] - s * w, mid[1] + c * w, mid[2]],
      q: Vec3 = [mid[0] + s * w, mid[1] - c * w, mid[2]];
    m.tri(b, q, p, i % 2 ? C.green : C.green2);
    m.tri(p, q, t, i % 2 ? C.green : C.green2);
  }
}
function tree(m: Solid, x: number, y: number, r: number, c: RGB): void {
  m.lathe(
    x,
    y,
    [
      [0.14 * r, 0],
      [0.1 * r, 1.2 * r],
    ],
    C.wood2,
    8,
  );
  m.ball(x, y, 1.9 * r, r, c, 9, 6, 1.05);
}
function desk(m: Solid, x: number, y: number): void {
  m.box(x - 0.33, x + 0.33, y - 0.02, y + 0.43, 0.68, 0.72, C.wood);
  m.box(x - 0.3, x + 0.3, y + 0.02, y + 0.4, 0.56, 0.68, C.metal);
  for (const a of [-1, 1]) {
    m.box(x + a * 0.29 - 0.018, x + a * 0.29 + 0.018, y, y + 0.03, 0, 0.6, C.metal);
    m.box(x + a * 0.29 - 0.018, x + a * 0.29 + 0.018, y + 0.38, y + 0.41, 0, 0.6, C.metal);
  }
  /* 椅子。聞き手が座る所では描かない */
  m.avoid(x, y - 0.3, 0.42, () => {
    m.box(x - 0.19, x + 0.19, y - 0.48, y - 0.12, 0.4, 0.43, C.wood);
    m.box(x - 0.19, x + 0.19, y - 0.51, y - 0.48, 0.6, 0.78, C.wood);
    for (const a of [-1, 1]) {
      m.box(x + a * 0.17 - 0.014, x + a * 0.17 + 0.014, y - 0.5, y - 0.47, 0, 0.78, C.metal);
      m.box(x + a * 0.17 - 0.014, x + a * 0.17 + 0.014, y - 0.16, y - 0.13, 0, 0.4, C.metal);
    }
  });
}
function clock(m: Solid, x: number, y: number, z: number, r: number): void {
  const p = (i: number, k: number, d: number): Vec3 => [
    x + k * Math.sin((i / 20) * 2 * Math.PI),
    y - d,
    z + k * Math.cos((i / 20) * 2 * Math.PI),
  ];
  for (let i = 0; i < 20; i++) {
    m.tri([x, y - 0.03, z], p(i + 1, r, 0.03), p(i, r, 0.03), C.dark);
    m.tri([x, y - 0.035, z], p(i + 1, 0.86 * r, 0.035), p(i, 0.86 * r, 0.035), C.white);
  }
  m.box(x - 0.008, x + 0.008, y - 0.045, y - 0.04, z, z + 0.7 * r, C.dark);
  m.box(x, x + 0.5 * r, y - 0.045, y - 0.04, z - 0.008, z + 0.008, C.dark);
}
function piano(m: Solid, x: number, y: number, z: number): void {
  const pts: [number, number][] = [
      [-0.75, -0.5],
      [0.75, -0.5],
      [0.75, 0.2],
      [0.55, 0.75],
      [0.2, 1.05],
      [0.1, 1.5],
      [-0.2, 1.8],
      [-0.6, 1.75],
      [-0.75, 1.4],
    ],
    z0 = z + 0.65,
    z1 = z + 1;
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = pts[i],
      [c, d] = pts[(i + 1) % pts.length];
    m.quad([x + a, y + b, z0], [x + c, y + d, z0], [x + c, y + d, z1], [x + a, y + b, z1], C.dark);
    if (i > 0 && i < pts.length - 1)
      m.tri([x + pts[0][0], y + pts[0][1], z1], [x + a, y + b, z1], [x + c, y + d, z1], [0.27, 0.28, 0.3]);
  }
  m.box(x - 0.68, x + 0.68, y - 0.72, y - 0.5, z0, z + 0.74, C.white, 0, C.white);
  for (const [a, b] of [
    [-0.6, -0.4],
    [0.6, -0.4],
    [-0.4, 1.5],
  ])
    m.box(x + a - 0.05, x + a + 0.05, y + b - 0.05, y + b + 0.05, z, z0, C.dark);
  m.box(x - 0.4, x + 0.4, y - 1.25, y - 0.95, z + 0.4, z + 0.48, C.dark);
}

const GLASS: RGB[] = [
  [0.42, 0.56, 0.66],
  [0.72, 0.6, 0.42],
  [0.62, 0.42, 0.42],
  [0.46, 0.6, 0.5],
];
/** 上が半円の窓。at は窓の中心からの横と高さを、部屋の座標へ移す */
function arch(at: (u: number, z: number) => Vec3, w: number, z0: number, z1: number, m: Solid): void {
  const poly = (k: number, lo: number): [number, number][] => {
      const out: [number, number][] = [
        [-k, lo],
        [k, lo],
      ];
      for (let i = 0; i <= 12; i++) out.push([k * Math.cos((i / 12) * Math.PI), z1 + k * Math.sin((i / 12) * Math.PI)]);
      return out;
    },
    g = poly(w, z0),
    f = poly(1.22 * w, z0 - 0.22 * w);
  for (let i = 0; i < f.length; i++) {
    const j = (i + 1) % f.length;
    m.quad(at(...f[i]), at(...f[j]), at(...g[j]), at(...g[i]), [0.84, 0.8, 0.73]);
  }
  /* ガラスは横に 2・縦に 6 の区切り */
  const rows = 6,
    top = z1 + w;
  for (let r = 0; r < rows; r++)
    for (const s of [-1, 1]) {
      const a = z0 + ((top - z0) * r) / rows,
        b = z0 + ((top - z0) * (r + 0.88)) / rows,
        half = (z: number) => (z <= z1 ? w : Math.sqrt(Math.max(0, w * w - (z - z1) ** 2))),
        c = GLASS[(r + (s > 0 ? 1 : 0)) % 4];
      m.quad(at(s * 0.06 * w, a), at(s * half(a), a), at(s * half(b), b), at(s * 0.06 * w, b), c, T.lit);
    }
}
/** 丸い窓 */
function rose(m: Solid, x: number, y: number, z: number, r: number): void {
  const p = (a: number, k: number): Vec3 => [x + k * Math.cos(a), y, z + k * Math.sin(a)],
    n = 12;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * 2 * Math.PI,
      b = ((i + 1) / 48) * 2 * Math.PI;
    m.quad(p(a, r), p(a, 1.15 * r), p(b, 1.15 * r), p(b, r), [0.84, 0.8, 0.73]);
  }
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.07) / n) * 2 * Math.PI,
      b = ((i + 0.93) / n) * 2 * Math.PI,
      c = (a + b) / 2;
    for (const [k0, k1, q] of [
      [0.32, 0.66, 0],
      [0.7, 0.97, 2],
    ] as const) {
      m.quad(p(a, k0 * r), p(a, k1 * r), p(c, k1 * r), p(c, k0 * r), GLASS[(i + q) % 4], T.lit);
      m.quad(p(c, k0 * r), p(c, k1 * r), p(b, k1 * r), p(b, k0 * r), GLASS[(i + q) % 4], T.lit);
    }
    m.tri([x, y, z], p(a, 0.28 * r), p(b, 0.28 * r), GLASS[1], T.lit);
  }
}
