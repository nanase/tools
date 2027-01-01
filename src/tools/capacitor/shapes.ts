/** このページだけの部品の形。座標は世界の座標で、基板の表が Z = 0。置くのは parts.ts */
import { lead, TIN } from '@lib/circuit/board/parts';
import type { Mesh, Paint, V3 } from '@lib/gfx/mesh';

/** 底のない箱。上の面と横の面を、線の電圧の色で塗れる */
function slab(m: Mesh, [x0, y0, z0]: V3, [x1, y1, z1]: V3, top: Paint, side: Paint = top): void {
  m.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], top, [0, 0, 1]);
  m.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], side, [0, 1, 0]);
  m.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], side, [0, -1, 0]);
  m.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], side, [-1, 0, 0]);
  m.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], side, [1, 0, 0]);
}

/** 向かい合う 2 枚の極板。h は奥行きの半分、g は間隔の半分。間の絶縁体は、透ける部品 glass に作る */
export function plates(
  m: Mesh,
  glass: Mesh,
  x: number,
  y: number,
  half: number,
  h: number,
  g: number,
  a: Paint,
  b: Paint,
): void {
  const t = 5,
    top = 50;
  for (const s of [-1, 1]) lead(m, x, y, 13, 'h', s * (g + t), s * half, 2.2);
  m.gloss = 0.5;
  slab(m, [x - g - t, y - h, 4], [x - g, y + h, top], a);
  slab(m, [x + g, y - h, 4], [x + g + t, y + h, top], b);
  m.gloss = 0.3;
  m.box(x - g - t - 4, y - h - 3, x + g + t + 4, y + h + 3, 0.4, 4, '#2b323a', 0.8);
  glass.gloss = 0.6;
  glass.box(x - g, y - h, x + g, y + h, 4, top - 2, '#7fe0c4');
}

/* ---------- 切り開いたコンデンサ ---------- */
/** コンデンサの種類: アルミ電解・積層セラミック・フィルム・円板形セラミック */
export type RealKind = 'el' | 'ml' | 'fi' | 'di';
/** 部品の名前と、それを書く点 */
export type Marks = { s: string; p: V3 }[];
export interface Cut {
  kind: RealKind;
  x: number;
  y: number;
  /** 開いた割合 0〜1 */
  t: number;
  /** 2 つの電極の色 */
  a: Paint;
  b: Paint;
  /** 広い画面の大きさ */
  big: boolean;
}
/** 巻いたコンデンサの、幅の半分と箔の長さ */
export const rollOf = (kind: RealKind, big: boolean): readonly [half: number, length: number] =>
  kind === 'el' ? (big ? [50, 372] : [40, 236]) : big ? [42, 330] : [34, 232];
/** 0〜1 の外を切り、両端をなめらかにする */
const smooth = (x: number): number => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
/** 巻いた形を透かさずに描くための、ほどく割合の上限。最後まで小さな巻きを残す */
const LOOSE = 0.86;

interface Layer {
  top: Paint;
  base: string;
  /** 厚さ */
  th: number;
  /** 金属の付かない縁の幅（奥・手前） */
  bare?: readonly [number, number];
  name?: string;
  /** 名前を書く場所: 奥の縁・手前の縁・層の途中 */
  at?: 'far' | 'near' | 'mid';
}
/** 巻いた層を右へほどく。t は 0（巻いた形）〜1。(x, y) はほどけ始める点。巻いた部分の半径を返す */
function unroll(
  m: Mesh,
  x: number,
  y: number,
  half: number,
  layers: readonly Layer[],
  t: number,
  /** 芯の半径・長さ・高さ・層の端をずらす量 */
  { r0, length, z0, step }: { r0: number; length: number; z0: number; step: number },
  marks: Marks,
): number {
  const gap = 0.5 + 0.9 * t,
    /* 1 巻きの厚さ */
    pitch = layers.reduce((s, q) => s + q.th + 0.5, 0),
    rest = length * (1 - t),
    flat = length - rest,
    R = Math.sqrt(r0 * r0 + (pitch * rest) / Math.PI),
    zc = z0 + R,
    turns = (2 * Math.PI * (R - r0)) / pitch;
  let up = 0;
  layers.forEach((q, k) => {
    /* 断面の点と、外側を向く法線。平らな部分の右端から、巻いた部分の内側へ並べる */
    const lift = up,
      end = flat - k * step * Math.min(1, t * 3),
      ps: { p: [number, number]; n: [number, number] }[] = [];
    if (end > 1)
      for (let i = 14; i > 0; i--) {
        const s = (end * i) / 14,
          /* 端に向けて層の間を開く */
          open = smooth(s / Math.max(60, flat)) * k * 3.2 * t;
        ps.push({ p: [x + s, z0 + lift + open], n: [0, 1] });
      }
    const n = Math.ceil(turns / 0.22);
    for (let i = 0; i <= n; i++) {
      const a = (turns * i) / n,
        r = R - (pitch * a) / (2 * Math.PI) - lift;
      if (r < 1) break;
      ps.push({ p: [x - r * Math.sin(a), zc - r * Math.cos(a)], n: [-Math.sin(a), Math.cos(a)] });
    }
    type Q = (typeof ps)[number];
    const [far, near] = q.bare ?? [0, 0],
      at = (e: Q, yy: number, d: number): V3 => [e.p[0] + e.n[0] * d, yy, e.p[1] + e.n[1] * d],
      /* 巻いた部分は外側の面も見えるので、法線を上に向ける */
      normal = (e: Q): V3 => (e.n[1] >= 0 ? [e.n[0], 0, e.n[1]] : [-e.n[0], 0, -e.n[1]]),
      pairs = (draw: (a: Q, b: Q) => void): void => {
        for (let i = 0; i + 1 < ps.length; i++) draw(ps[i], ps[i + 1]);
      },
      strip = (y0: number, y1: number, c: Paint, d: number): void =>
        pairs((a, b) => {
          const [na, nb] = [normal(a), normal(b)];
          m.tri(at(a, y0, d), at(a, y1, d), at(b, y1, d), na, na, nb, c);
          m.tri(at(a, y0, d), at(b, y1, d), at(b, y0, d), na, nb, nb, c);
        });
    m.gloss = 0.35;
    strip(y - half, y + half, q.base, 0);
    m.gloss = 0.6;
    strip(y - half + far, y + half - near, q.top, q.th);
    /* 手前の切り口 */
    const rim = near ? q.base : q.top;
    pairs((a, b) => {
      const Y = y + half;
      m.quad(at(a, Y, 0), at(b, Y, 0), at(b, Y, q.th), at(a, Y, q.th), rim, [0, 0.8, 0.6]);
    });
    if (q.name && t > 0.4) {
      const [px, pz] = ps[0].p;
      marks.push({
        s: q.name,
        p:
          q.at === 'mid'
            ? [x + end * 0.56, y - 6, pz]
            : [px - 8, q.at === 'far' ? y - half - 20 : y + half + (q.name === '電解紙' ? 3 : 0), pz],
      });
    }
    up += q.th + gap;
  });
  return R;
}

/** アルミ電解とフィルム。ケースを奥へ抜いてから、巻いた層を右へほどく */
function roll(m: Mesh, { kind, x, y, t, a, b, big }: Cut, marks: Marks): void {
  const el = kind === 'el',
    [half, length] = rollOf(kind, big),
    paper = { top: '#e6dcc0', base: '#d6cba9', th: 1.1, name: '電解紙', at: 'near' } as const,
    foil = '#8d979f',
    film = '#bcd9e4',
    layers: Layer[] = el
      ? [
          paper,
          { top: b, base: foil, th: 1.4, name: '陰極箔', at: 'far' },
          paper,
          { top: a, base: foil, th: 1.7, name: '陽極箔', at: 'far' },
          {
            top: '#4fae95',
            base: '#4fae95',
            th: 0.6,
            name: big ? '酸化皮膜（絶縁体）' : '酸化皮膜',
            at: 'mid',
          },
        ]
      : [
          { top: b, base: film, th: 1.6, bare: [9, 0] },
          { top: a, base: film, th: 1.6, bare: [0, 9], name: '金属化フィルム', at: 'near' },
        ],
    /* 前半でケースを抜き、後半でほどく */
    off = smooth(t / 0.18),
    R = unroll(
      m,
      x,
      y,
      half,
      layers,
      smooth((t - 0.18) / 0.82) * LOOSE,
      { r0: el ? 5 : 8, length, z0: 5, step: el ? (big ? 28 : 21) : 40 },
      marks,
    ),
    /* ケースの中心と半径 */
    cy = y - off * (big ? 128 : 112),
    r = Math.sqrt((el ? 25 : 64) + ((el ? 8.4 : 4.2) * length) / Math.PI) + 3.5;
  if (el) can(m, x, cy, half, r, off > 0.02);
  else {
    const c = '#d9584a',
      w = r + 1;
    m.gloss = 0.4;
    m.box(x - w, cy - half - 5, x + w, cy + half + 5, 0.5, 2 * r + 5, c, 1.6);
    if (off >= 0.02) {
      /* 空になった内側 */
      const Y = cy + half + 5.2;
      m.gloss = 0.1;
      m.quad([x - w + 3, Y, 3], [x + w - 3, Y, 3], [x + w - 3, Y, 2 * r + 2], [x - w + 3, Y, 2 * r + 2], '#5a211b');
    }
  }
  if (off > 0.6) marks.push({ s: el ? 'アルミケース' : '樹脂ケース', p: [x, cy - half, r * 2 + 6] });
  const front = y + half,
    wire = (...ps: V3[]): void => m.tube(ps, 1.7, TIN);
  m.gloss = 0.7;
  if (el) {
    /* 端子。巻いた部分の手前から出る */
    for (const s of [-1, 1])
      wire(
        [x + s * 5, front - 6, 5 + R * 0.6],
        [x + s * 6, front + 8, 5 + R * 0.5],
        [x + s * 13, front + 16, 4],
        [x + s * 14, front + 21, 2],
        [x + s * 14, front + 21, -0.5],
      );
    return;
  }
  /* 両端の面に付けた金属から、端子を 1 本ずつ出す */
  const zc = 5 + R,
    back = y - half;
  for (const s of [-1, 1] as const) {
    const ring: [number, number, string][] = [
      [s * (half - 0.5), R + 0.4, TIN],
      [s * (half + 2.5), R - 1, TIN],
      [s * (half + 2.5), 0, TIN],
    ];
    m.spin([x, y, zc], 'y', s > 0 ? ring : ring.reverse(), 32);
  }
  wire(
    [x, front + 2, zc],
    [x + 4, front + 8, zc * 0.8],
    [x + 13, front + 16, 4],
    [x + 14, front + 21, 2],
    [x + 14, front + 21, -0.5],
  );
  wire(
    [x, back - 3, zc],
    [x - 24, back - 3, zc],
    [x - 24, back + 8, zc],
    [x - 24, front + 10, zc * 0.6],
    [x - 24, front + 21, 2],
    [x - 24, front + 21, -0.5],
  );
}
/** アルミ電解のケース。empty なら手前の口から空の中が見える */
function can(m: Mesh, x: number, y: number, half: number, r: number, empty: boolean): void {
  const AL = '#c3cad0',
    BLUE = '#24467c',
    at: V3 = [x, y, r + 3];
  m.gloss = 0.6;
  m.spin(
    at,
    'y',
    [
      [-half - 5, 0, AL],
      [-half - 5, r - 2, AL],
      [-half - 3, r, BLUE],
      [half - 3, r, BLUE],
      [half + 1, r - 1.4, AL],
      [half + 5, r, AL],
    ],
    40,
    /* − の側を示す白い線 */
    (g, c) => (c === BLUE && Math.abs(g - 0.6) < 0.32 ? '#cfd8e2' : c),
  );
  m.gloss = 0.1;
  m.spin(
    at,
    'y',
    empty
      ? [
          [half + 5, r - 0.2, '#6d767d'],
          [half - 14, r - 1.2, '#30363c'],
          [half - 14, 0, '#30363c'],
        ]
      : [
          [half + 5, r - 0.2, '#22262a'],
          [half + 5, 0, '#22262a'],
        ],
    40,
  );
}

/** 積層セラミック。両端の外部電極を外してから、層の間を広げて奥へずらす */
function stack(m: Mesh, { x, y, t, a, b, big }: Cut, marks: Marks): void {
  const K = big ? 1.4 : 1,
    /* 本体の幅と奥行きの半分、層の数と厚さ */
    W = 62 * K,
    D = 38 * K,
    n = 6,
    dz = 6 * K,
    thick = dz * 0.86,
    open = smooth(t),
    off = smooth(t / 0.25),
    pitch = dz + open * 14 * K,
    shift = open * 11 * K,
    front = y + 10 + ((n - 1) * shift) / 2,
    body = (y0: number, z0: number, z1: number): void => {
      m.gloss = 0.25;
      slab(m, [x - W, y0 - D, z0], [x + W, y0 + D, z1], '#c9a77c', '#b08c62');
    };
  for (let i = 0; i < n; i++) {
    const z = 3 + i * pitch,
      yy = front - i * shift,
      left = i % 2 === 0;
    body(yy, z, z + thick);
    m.gloss = 0.7;
    /* 内部電極は 1 層おきに、左と右の端まで届く */
    if (i < n - 1 || open > 0)
      slab(
        m,
        [x - W + (left ? 1 : 15), yy - D + 7, z + thick],
        [x + W - (left ? 15 : 1), yy + D - 7, z + thick + 0.9],
        left ? a : b,
      );
    if (open > 0.3 && i === n - 1) marks.push({ s: '内部電極', p: [x, yy - D + 6, z + dz] });
    if (open > 0.3 && i === 0) marks.push({ s: 'セラミック', p: [x + W * 0.55, yy + D, z] });
  }
  if (off < 0.98) body(y + 10, 3 + (n - 1) * pitch + thick + off * 40, 3 + (n - 1) * pitch + thick + dz + off * 40);
  m.gloss = 0.7;
  const top = 6 + (n + 1) * dz;
  for (const s of [-1, 1]) {
    const ex = x + s * (W + off * 26),
      [x0, x1] = s > 0 ? [ex - 13, ex + 5] : [ex - 5, ex + 13];
    slab(m, [x0, y + 7 - D, 1], [x1, y + 13 + D, top], TIN, '#aab4bb');
    if (off > 0.6 && s > 0) marks.push({ s: '外部電極', p: [ex, y + 10 - D, top + 2] });
  }
}

/** 円板。z0 から厚さ h */
function disc(m: Mesh, x: number, y: number, z0: number, r: number, h: number, top: Paint, side: Paint): void {
  const N = 48,
    up: V3 = [0, 0, 1],
    at = (a: number, z: number): V3 => [x + r * Math.cos(a), y + r * Math.sin(a), z],
    out = (a: number): V3 => [Math.cos(a), Math.sin(a), 0];
  for (let i = 0; i < N; i++) {
    const [p, q] = [(i / N) * 2 * Math.PI, ((i + 1) / N) * 2 * Math.PI];
    m.tri([x, y, z0 + h], at(p, z0 + h), at(q, z0 + h), up, up, up, top);
    m.tri(at(p, z0), at(q, z0), at(q, z0 + h), out(p), out(q), out(q), side);
    m.tri(at(p, z0), at(q, z0 + h), at(p, z0 + h), out(p), out(q), out(p), side);
  }
}
/** 円板形セラミック。樹脂を持ち上げて外してから、電極・円板・電極の間を広げる */
function plate(m: Mesh, glass: Mesh, { x, y, t, a, b, big }: Cut, marks: Marks): void {
  const K = big ? 1.4 : 1,
    open = smooth((t - 0.15) / 0.85),
    off = smooth(t / 0.15),
    /* 下から数えて k 枚目の位置 */
    put = (k: number): [number, number] => [y + 8 + (1 - k) * open * 30 * K, 4 + k * (3.4 * K + open * 26 * K)],
    [[y0, z0], [y1, z1], [y2, z2]] = [put(0), put(1), put(2)],
    /* 端子は左右に離し、それぞれの電極の横から付ける */
    o = (30 + 14 * open) * K,
    wire = (s: number, yy: number, z: number): void =>
      m.tube(
        [
          [x + s * 44 * K, y + 62 * K, -0.5],
          [x + s * 44 * K, y + 62 * K, 3],
          [x + s * o, y + 50 * K, 4 + (z - 4) * 0.5],
          [x + s * o, yy + 4, z],
          [x + s * (o - 3), yy, z],
          [x + s * 24 * K, yy, z],
        ],
        1.7,
        TIN,
      );
  m.gloss = 0.7;
  wire(-1, y0, z0 + 2);
  disc(m, x, y0, z0, 34 * K, 1.6, b, b);
  m.gloss = 0.3;
  disc(m, x, y1, z1, 40 * K, 8 * K, '#d9c9a6', '#bfae88');
  m.gloss = 0.7;
  disc(m, x, y2, z2 + 4.8 * K, 34 * K, 1.6, a, a);
  wire(1, y2, z2 + 5.4 * K + 2);
  if (off < 0.98) {
    const coat = off < 0.02 ? m : glass,
      c = '#c98a3d';
    coat.gloss = 0.4;
    coat.spin(
      [x, y + 8, 12 * K + off * 40],
      'z',
      [
        [-9 * K, 30 * K, c],
        [-8 * K, 40 * K, c],
        [-3 * K, 45 * K, c],
        [4 * K, 45 * K, c],
        [9 * K, 38 * K, c],
        [10 * K, 0, c],
      ],
      48,
    );
  }
  if (open > 0.3)
    marks.push(
      { s: '電極', p: [x - 24 * K, y2 - 14 * K, z2 + 7 * K] },
      { s: 'セラミックの円板', p: [x, y1 + 19 * K, z1 + 8 * K] },
    );
}

/** 切り開いたコンデンサを作り、部品の名前を書く点を返す。透ける部品は glass に作る */
export function real(m: Mesh, glass: Mesh, q: Cut): Marks {
  const marks: Marks = [];
  if (q.kind === 'ml') stack(m, q, marks);
  else if (q.kind === 'di') plate(m, glass, q, marks);
  else roll(m, q, marks);
  return marks;
}
