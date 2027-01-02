/** このページだけの部品の形。座標は世界の座標で、基板の表が Z = 0 */
import { bandsOf, body, lead, TIN } from '@lib/circuit/board/parts';
import type { Mesh, Paint, V3 } from '@lib/gfx/mesh';
import { boneOf } from '@lib/gfx/turned';
import { type Film, patches, startOf } from './model';

const CERAMIC = '#eee8da',
  CAP = '#c3cad0',
  CARBON = '#3a3d42',
  NICHROME = '#a9a39a',
  WIRE = '#b98a5c';
/** 塗装の色: 炭素皮膜と金属皮膜 */
export const COAT = { c: '#dfb888', m: '#8cc0cf', w: '#7d8f86' } as const;

/* ---------- 皮膜 ---------- */
/** 軸の位置 t・角度 a の点。角度は手前が 0、上が π/2 */
const onRod = (o: V3, t: number, a: number, r: number): V3 => [
  o[0] + t,
  o[1] + r * Math.cos(a),
  o[2] + r * Math.sin(a),
];
/** 溝のある皮膜。turn は全体を回す角度。paint は電圧の割合 → 色 */
export function film(m: Mesh, o: V3, f: Film, turn: number, paint: (t: number) => Paint): void {
  patches(f, (a0, a1, [x0, x1, x2, x3], [t0, t1]) => {
    const [a, b] = [a0 + turn, a1 + turn],
      na: V3 = [0, Math.cos(a), Math.sin(a)],
      nb: V3 = [0, Math.cos(b), Math.sin(b)],
      [p, q] = [paint(t0), paint(t1)],
      [A, B, C, D] = [onRod(o, x0, a, f.R), onRod(o, x1, b, f.R), onRod(o, x2, b, f.R), onRod(o, x3, a, f.R)];
    m.tri(A, D, C, na, na, nb, p, q, q);
    m.tri(A, C, B, na, nb, nb, p, q, p);
  });
}
/** 一部を切り取った円筒の面 */
function shell(
  m: Mesh,
  o: V3,
  prof: readonly (readonly [number, number, string])[],
  from: number,
  to: number,
  inside = false,
): void {
  const n = 44,
    s = inside ? -1 : 1;
  for (let k = 0; k + 1 < prof.length; k++) {
    const [t0, r0, c] = prof[k],
      [t1, r1] = prof[k + 1],
      l = Math.hypot(t1 - t0, r1 - r0) || 1,
      [u, w] = [(-s * (r1 - r0)) / l, (s * (t1 - t0)) / l];
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / n,
        b = from + ((to - from) * (i + 1)) / n,
        na: V3 = [u, w * Math.cos(a), w * Math.sin(a)],
        nb: V3 = [u, w * Math.cos(b), w * Math.sin(b)];
      m.tri(onRod(o, t0, a, r0), onRod(o, t0, b, r0), onRod(o, t1, b, r1), na, nb, nb, c);
      m.tri(onRod(o, t0, a, r0), onRod(o, t1, b, r1), onRod(o, t1, a, r1), na, nb, na, c);
    }
  }
}
/** 塗装を切り取る角度の範囲。この間だけ中が見える */
export const OPEN = [-0.5, 1.95] as const;
export interface Rod {
  o: V3;
  /** 本体の長さの半分・半径と、穴までの長さ */
  H: number;
  R: number;
  pad: number;
}
/** 色の線の位置と色。val は抵抗値 */
function stripes(H: number, val: number): [number, number, string][] {
  const bd = bandsOf(val),
    at = bd.length === 5 ? [-0.62, -0.38, -0.14, 0.1, 0.62] : [-0.6, -0.3, 0, 0.62];
  return bd.map((c, i) => [at[i] * H, H * 0.13, c]);
}
/** セラミックの基体・皮膜・キャップ・リード線。coat なら、手前と上を切り取った塗装も付ける */
export function rod(
  m: Mesh,
  q: Rod,
  f: Film,
  turn: number,
  paint: (t: number) => Paint,
  coat?: { c: string; val: number },
): void {
  const { o, H, R, pad } = q,
    lr = Math.max(1.8, R * 0.11);
  for (const s of [-1, 1]) lead(m, o[0], o[1], o[2], 'h', s * (H + 1), s * pad, lr);
  m.gloss = 0.25;
  m.spin(o, 'x', [
    [-H + 1, f.R - 1.1, CERAMIC],
    [H - 1, f.R - 1.1, CERAMIC],
  ]);
  m.gloss = 0.45;
  film(m, o, f, turn, paint);
  m.gloss = 0.8;
  for (const s of [-1, 1]) {
    const e = (t: number): number => s * t,
      p: [number, number, string][] = [
        [e(f.H - 1), f.R - 1, CAP],
        [e(f.H - 1), f.R + 1.6, CAP],
        [e(H - 1.2), f.R + 1.6, CAP],
        [e(H), f.R * 0.9, CAP],
        [e(H), lr, CAP],
      ];
    m.spin(o, 'x', s > 0 ? p : p.reverse());
  }
  if (!coat) return;
  const ss = stripes(H, coat.val),
    cut = [...new Set([-H - 1.5, -H, H, H + 1.5, ...ss.flatMap(([t, w]) => [t - w / 2, t + w / 2])])].sort(
      (a, b) => a - b,
    ),
    rr = (t: number): number => (Math.abs(t) > H ? R - 2 : R);
  m.gloss = 0.4;
  const [a, b] = [OPEN[1], OPEN[0] + 2 * Math.PI];
  shell(
    m,
    o,
    cut.map((t, i) => {
      const mid = (t + (cut[i + 1] ?? t)) / 2;
      return [t, rr(t), ss.find(([c, w]) => Math.abs(mid - c) < w / 2)?.[2] ?? coat.c];
    }),
    a,
    b,
  );
  /* 切り口。塗装の厚さを見せる */
  m.gloss = 0.1;
  for (const [g, n] of [
    [a, 1],
    [b, -1],
  ] as const)
    m.quad(onRod(o, -H, g, f.R + 1.7), onRod(o, H, g, f.R + 1.7), onRod(o, H, g, R), onRod(o, -H, g, R), '#b98f5f', [
      0,
      n * Math.sin(g),
      -n * Math.cos(g),
    ]);
}

/* ---------- 種類と構造 ---------- */
export type RealKind = 'c' | 'm' | 'w' | 'ce' | 'ch' | 'vr';
/** 名前と文字の位置、指す所 */
export type Marks = { s: string; p: V3; an?: 'start' | 'end'; to?: V3 }[];
const ease = (x: number): number => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
/** 巻いた抵抗線 */
function coil(m: Mesh, o: V3, H: number, R: number, n: number, r: number): void {
  const ps: V3[] = [];
  for (let i = 0; i <= n * 26; i++) ps.push(onRod(o, -H + (2 * H * i) / (n * 26), (i / 26) * 2 * Math.PI, R));
  m.gloss = 0.8;
  m.tube(ps, r, WIRE, 6);
}
/** 分解した部品。t は 0（元の形）〜1。k は大きさの倍率 */
export function real(m: Mesh, kind: RealKind, x: number, y: number, t: number, k: number): Marks {
  const up = ease(t),
    lift = up * 62 * k;
  if (kind === 'c' || kind === 'm' || kind === 'w') {
    const H = 62 * k,
      R = 19 * k,
      o: V3 = [x, y, R + 4],
      hi: V3 = [x, y, o[2] + lift],
      f: Film = { H: H * 0.86, R: R - 2.6 * k, p: kind === 'm' ? 9 * k : 15 * k, k: 2 * k, g: kind === 'm' ? 9 : 5.6 },
      dark = kind === 'c' ? CARBON : NICHROME;
    if (kind === 'w') {
      for (const s of [-1, 1]) lead(m, x, y, o[2], 'h', s * (H + 1), s * (H + 20 * k), 2);
      m.gloss = 0.2;
      m.spin(o, 'x', [
        [-H + 1, f.R - 2, CERAMIC],
        [H - 1, f.R - 2, CERAMIC],
      ]);
      coil(m, o, f.H, f.R - 0.8, 13, 1.5 * k);
      m.gloss = 0.8;
      for (const s of [-1, 1])
        m.spin(o, 'x', [
          [s > 0 ? f.H - 2 : -H, 0, CAP],
          [s > 0 ? f.H - 2 : -H, f.R + 1.2, CAP],
          [s > 0 ? H : 2 - f.H, f.R + 1.2, CAP],
          [s > 0 ? H : 2 - f.H, 0, CAP],
        ]);
    } else rod(m, { o, H, R, pad: H + 20 * k }, f, 0.6, () => dark);
    m.gloss = kind === 'w' ? 0.12 : 0.45;
    body(
      m,
      hi,
      'h',
      boneOf(H, R, kind === 'w' ? R : R * 0.9, R * 0.6, H * 0.34, 2),
      H + 2,
      COAT[kind],
      kind === 'w' ? [] : stripes(H, kind === 'c' ? 220 : 1210),
    );
    if (t < 0.6) return [];
    return [
      { s: kind === 'w' ? '外装（セメント塗装）' : '外装（塗装）', p: [x, y - R - 20, hi[2]] },
      {
        s: kind === 'w' ? '抵抗線' : kind === 'c' ? '炭素皮膜' : '金属皮膜',
        p: [x, y + R + 26, 0],
        to: [x + 4, y + R * 0.8, o[2]],
      },
      { s: 'キャップ', p: [x + H - 2, y + R + 26, 0], to: [x + H - 4, y + R * 0.8, o[2]] },
      {
        s: 'セラミック（基体）',
        p: [x - H - 2, y + R + 26, 0],
        to:
          kind === 'w'
            ? [x - f.H + 7 * k, y + R * 0.7, o[2] + 4]
            : onRod(o, startOf(f) + f.p * 1.06, 0.6 + 0.12 * Math.PI, f.R),
      },
    ];
  }
  if (kind === 'ce') {
    const [W, D, Z] = [70 * k, 20 * k, 34 * k],
      H = 50 * k,
      R = 10 * k,
      o: V3 = [x, y, 16 * k];
    for (const s of [-1, 1]) lead(m, x, y, o[2], 'h', s * (H + 1), s * (W + 14 * k), 2);
    m.gloss = 0.2;
    m.spin(o, 'x', [
      [-H + 1, R - 2, CERAMIC],
      [H - 1, R - 2, CERAMIC],
    ]);
    coil(m, o, H * 0.84, R - 0.6, 12, 1.3 * k);
    m.gloss = 0.8;
    for (const s of [-1, 1])
      m.spin(o, 'x', [
        [s > 0 ? H * 0.82 : -H, 0, CAP],
        [s > 0 ? H * 0.82 : -H, R + 1, CAP],
        [s > 0 ? H : -H * 0.82, R + 1, CAP],
        [s > 0 ? H : -H * 0.82, 0, CAP],
      ]);
    /* 奥の半分だけ残したセメント */
    m.gloss = 0.05;
    m.box(x - W + 4, y - D + 3, x + W - 4, y - 2, 0.5, Z - 7 * k, '#b9b7ae');
    m.gloss = 0.25;
    m.box(x - W, y - D, x + W, y + D, 0.5 + lift * 1.05, Z + lift * 1.05, '#f4f1e8', 1.2);
    if (t < 0.6) return [];
    return [
      { s: 'セラミックのケース', p: [x, y - D - 16, Z + lift] },
      { s: '抵抗線', p: [x, y + D + 20, 0], to: [x, y + R * 0.8, o[2]] },
      { s: 'セメント', p: [x - W + 12, y + D + 20, 0], to: [x - W + 12, y, Z * 0.5] },
    ];
  }
  if (kind === 'ch') {
    const [W, D, Z] = [52 * k, 27 * k, 15 * k];
    m.gloss = 0.3;
    m.box(x - W + 1, y - D, x + W - 1, y + D, 2, Z, CERAMIC, 0.6);
    /* 抵抗体と、抵抗値を合わせる L 字の切れ込み */
    m.gloss = 0.4;
    m.box(x - W * 0.66, y - D * 0.72, x + W * 0.66, y + D * 0.72, Z, Z + 1.6, CARBON);
    m.gloss = 1;
    m.ribbon(
      [
        [x - W * 0.12, y + D * 0.74],
        [x - W * 0.12, y - D * 0.05],
        [x + W * 0.26, y - D * 0.05],
      ],
      Z + 1.9,
      2.4 * k,
      CERAMIC,
      false,
    );
    m.gloss = 0.8;
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [x - W - 2, x - W * 0.6] : [x + W * 0.6, x + W + 2];
      m.box(a, y - D - 0.6, b, y + D + 0.6, 0.5, Z + 2.2, '#d3d9de', 0.8);
    }
    const z = Z + 2.4 + lift * 0.8;
    m.gloss = 0.5;
    m.box(x - W * 0.76, y - D + 1, x + W * 0.76, y + D - 1, z, z + 3.4, '#22272c', 1);
    if (t < 0.6) return [];
    return [
      { s: '保護膜', p: [x, y, z + 14] },
      { s: '抵抗体', p: [x + 4, y + D + 22, 0], to: [x + 4, y + D * 0.45, Z + 2] },
      { s: '電極', p: [x + W + 2, y + D + 22, 0], to: [x + W * 0.8, y + D * 0.6, Z + 2] },
      { s: 'アルミナ基板', p: [x - W - 2, y + D + 22, 0], to: [x - W * 0.52, y + D * 0.88, Z] },
    ];
  }
  /* 可変抵抗器。手前に 3 本の端子 */
  const R = 38 * k,
    ring = R * 0.72,
    a0 = 0.72,
    arc = (v: number): [number, number] => {
      const a = Math.PI / 2 + a0 + v * (2 * Math.PI - 2 * a0);
      return [x + ring * Math.cos(a), y + ring * Math.sin(a)];
    };
  m.gloss = 0.7;
  for (const d of [-1, 0, 1])
    m.box(x + d * 24 * k - 3, y + R * 0.5, x + d * 24 * k + 3, y + R + 16 * k, 4, 6.4, TIN, 0.3);
  m.gloss = 0.3;
  m.spin(
    [x, y, 0],
    'z',
    [
      [0.5, R, '#6f4a2c'],
      [8, R, '#6f4a2c'],
      [8, 0, '#6f4a2c'],
    ],
    48,
  );
  m.gloss = 1;
  m.ribbon(
    Array.from({ length: 49 }, (_, i) => arc(i / 48)),
    8.3,
    10 * k,
    CARBON,
  );
  m.ribbon(
    [
      [x, y + R * 0.9],
      [x, y],
    ],
    8.3,
    5 * k,
    TIN,
  );
  const w = arc(0.68),
    l = Math.hypot(w[0] - x, w[1] - y),
    [ux, uy] = [(w[0] - x) / l, (w[1] - y) / l];
  m.gloss = 0.8;
  m.tube(
    [
      [x, y, 12],
      [x + ux * l * 0.55, y + uy * l * 0.55, 14],
      [w[0], w[1], 9.6],
    ],
    2.4 * k,
    '#d8b257',
  );
  const z = 9 + lift;
  m.gloss = 0.6;
  m.spin(
    [x, y, z],
    'z',
    [
      [0, R + 1.5, '#aeb7be'],
      [13 * k, R + 1.5, '#aeb7be'],
      [14 * k, R, '#aeb7be'],
      [14 * k, 8 * k, '#aeb7be'],
      [17 * k, 8 * k, '#d3d9de'],
      [17 * k, 5.5 * k, '#d3d9de'],
      [34 * k, 5.5 * k, '#d3d9de'],
      [35 * k, 4.6 * k, '#d3d9de'],
      [35 * k, 0, '#d3d9de'],
    ],
    44,
  );
  if (t < 0.6) return [];
  return [
    { s: '軸とカバー', p: [x + R + 10, y, z + 14], an: 'start' },
    { s: '抵抗体', p: [x - R - 12, y, 4], an: 'end', to: [x - ring, y, 9] },
    { s: k < 1.3 ? '摺動子' : '摺動子（ワイパー）', p: [x + R + 12, y + 12, 4], an: 'start', to: [w[0], w[1], 10] },
  ];
}
/** 部品の端から、線をつなぐ穴までの長さ */
export const reach = (kind: RealKind, k: number): number => ({ c: 82, m: 82, w: 82, ce: 84, ch: 58, vr: 24 })[kind] * k;

/** しずく形のサーミスタ。横に置く */
export function bead(m: Mesh, x: number, y: number, pad: number): void {
  for (const s of [-1, 1]) lead(m, x, y, 8, 'h', s * 5, s * pad, 1.2);
  m.gloss = 0.7;
  m.spin([x, y, 0], 'z', [
    [1.5, 5, '#2c3137'],
    [4, 8.6, '#2c3137'],
    [8, 10, '#2c3137'],
    [12, 8.6, '#2c3137'],
    [15, 5, '#2c3137'],
    [16, 0, '#2c3137'],
  ]);
}
