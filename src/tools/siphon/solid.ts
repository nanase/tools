/**
 * 断面で切った 3D モデルを描く関数。手前の面 y = 0 が今までの断面図と同じ位置で、奥（y が正）は右上へずらして描く。
 * 面ごとに向きで明るさを変え、輪郭線は引かない
 */

import { COL, type Ctx, clipBelow, type G, TAU, type View } from './fig';
import { lin, path, pick, type Stop, wave } from './kit';
import type { Pt } from './model';

export type P3 = readonly [number, number, number];
export interface Solid {
  g: G;
  V: View;
  /** 奥へ 1 m 進むときの、画面の右と上へのずれ [m] */
  dx: number;
  dz: number;
}
export const px = (s: Solid, [x, y, z]: P3): [number, number] => [s.V.X(x + y * s.dx), s.V.Z(z + y * s.dz)];
export function mix(a: string, b: string, t: number): string {
  const n = (s: string, i: number) => Number.parseInt(s.slice(1 + i * 2, 3 + i * 2), 16),
    c = [0, 1, 2].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/** 明るさ f（1 が元の色。大きいほど白へ、小さいほど青みのある黒へ寄せる） */
export const tone = (c: string, f: number): string =>
  f >= 1 ? mix(c, '#ffffff', Math.min(1, f - 1)) : mix('#14202e', c, Math.max(0, f));
/** 向き n の面の明るさ。光は左上の手前から差す */
export function lit(nx: number, ny: number, nz: number): number {
  const l = Math.hypot(nx, ny, nz) || 1,
    d = (nx * -0.42 + ny * -0.5 + nz * 0.76) / l;
  return 0.8 + d * 0.32;
}
export function quad(s: Solid, pts: readonly P3[], col: string, seam = true): void {
  const { g } = s;
  g.beginPath();
  for (const p of pts) g.lineTo(...px(s, p));
  g.closePath();
  g.fillStyle = col;
  g.fill();
  /* となりの面との細いすき間を同じ色でふさぐ */
  if (!seam) return;
  g.strokeStyle = col;
  g.lineWidth = 0.7;
  g.stroke();
}
/** 向きから色を決めて塗る。面の向きはいつも見る人の側にそろえるので、くぼみの内側にも使える */
export function facet(s: Solid, pts: readonly P3[], col: string): void {
  const [a, b, c] = pts,
    u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  if (n[0] * s.dx - n[1] + n[2] * s.dz < 0) n = n.map((q) => -q);
  quad(s, pts, tone(col, lit(n[0], n[1], n[2])));
}
/** 直方体（見えるのは上・右・手前） */
export function block(
  s: Solid,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  col: string,
  front = col,
): void {
  facet(
    s,
    [
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [x1, y0, z1],
    ],
    col,
  );
  facet(
    s,
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    col,
  );
  facet(
    s,
    [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ],
    front,
  );
}
/** 角を丸めた長方形の点（左下から反時計回り） */
export function round(x0: number, z0: number, x1: number, z1: number, r: number, n = 7): Pt[] {
  const o: Pt[] = [];
  for (const [cx, cz, a] of [
    [x1 - r, z0 + r, -Math.PI / 2],
    [x1 - r, z1 - r, 0],
    [x0 + r, z1 - r, Math.PI / 2],
    [x0 + r, z0 + r, Math.PI],
  ])
    for (let i = 0; i <= n; i++) {
      const t = a + (i / n) * (Math.PI / 2);
      o.push([cx + Math.cos(t) * r, cz + Math.sin(t) * r]);
    }
  return o;
}
const area = (p: readonly Pt[]): number =>
  p.reduce((q, a, i) => q + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0);
/** 断面の形を奥へ伸ばした立体（外側）。手前の面は front の色 */
export function prism(s: Solid, pts: readonly Pt[], y0: number, y1: number, col: string, front: string | null): void {
  const w = Math.sign(area(pts));
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length],
      nx = (b[1] - a[1]) * w,
      nz = -(b[0] - a[0]) * w;
    if (nx * s.dx + nz * s.dz <= 0) return;
    quad(
      s,
      [
        [a[0], y0, a[1]],
        [b[0], y0, b[1]],
        [b[0], y1, b[1]],
        [a[0], y1, a[1]],
      ],
      tone(col, lit(nx, 0, nz)),
    );
  });
  if (front)
    quad(
      s,
      pts.map(([x, z]) => [x, y0, z] as const),
      front,
      false,
    );
}
/** 断面の形にくり抜いた穴の内側（奥の壁・左の壁・床）。手前の口で切り取る */
export function hollow(s: Solid, pts: readonly Pt[], y1: number, col: string, then?: () => void): void {
  const { g, V } = s,
    w = Math.sign(area(pts));
  g.save();
  path(g, V, pts);
  g.clip();
  quad(
    s,
    pts.map(([x, z]) => [x, y1, z] as const),
    tone(col, lit(0, -1, 0)),
  );
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length],
      nx = -(b[1] - a[1]) * w,
      nz = (b[0] - a[0]) * w;
    if (nx * s.dx + nz * s.dz <= 0) return;
    quad(
      s,
      [
        [a[0], 0, a[1]],
        [b[0], 0, b[1]],
        [b[0], y1, b[1]],
        [a[0], y1, a[1]],
      ],
      tone(col, lit(nx, 0, nz)),
    );
  });
  then?.();
  g.restore();
}
/** 断面の面（x と z）の中で、点 (x, z) を中心に右へ傾ける角度 */
export interface Turn {
  x: number;
  z: number;
  a: number;
}
/** 軸のまわりに回した立体（こま・つぼの形）。prof は [半径, 高さ] を下から。turn があれば、高さ 0 をその中心に置いて傾ける */
export function lathe(s: Solid, xc: number, yc: number, prof: readonly Pt[], col: string, n = 22, turn?: Turn): void {
  const co = turn ? Math.cos(turn.a) : 1,
    si = turn ? Math.sin(turn.a) : 0,
    ax = turn?.x ?? xc,
    az = turn?.z ?? 0,
    put = (u: number, y: number, w: number): P3 => [ax + u * co + w * si, y, az - u * si + w * co];
  for (let j = 0; j + 1 < prof.length; j++) {
    const [r0, z0] = prof[j],
      [r1, z1] = prof[j + 1];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2,
        b = ((i + 1) / n) * Math.PI * 2,
        m = (a + b) / 2,
        u = Math.cos(m) * (z1 - z0),
        ny = Math.sin(m) * (z1 - z0),
        w = -(r1 - r0),
        nx = u * co + w * si,
        nz = -u * si + w * co;
      if (nx * s.dx - ny + nz * s.dz <= 0) continue;
      const at = (r: number, t: number, z: number): P3 => put(Math.cos(t) * r, yc + Math.sin(t) * r, z);
      quad(s, [at(r0, a, z0), at(r0, b, z0), at(r1, b, z1), at(r1, a, z1)], tone(col, lit(nx, ny, nz)));
    }
  }
  const [r, z] = prof[prof.length - 1];
  if (r > 0)
    quad(
      s,
      Array.from({ length: n }, (_, i) => {
        const t = (i / n) * Math.PI * 2;
        return put(Math.cos(t) * r, yc + Math.sin(t) * r, z);
      }),
      tone(col, lit(si, 0, co)),
    );
}
/**
 * 軸のまわりに回した器を縦半分に切った形。見える外側・奥の内側の面・縁を描く。切り口は呼ぶ側が塗る。
 * outer と inner は [半径, 高さ] を下から
 */
export function halfLathe(
  s: Solid,
  xc: number,
  outer: readonly Pt[],
  inner: readonly Pt[],
  col: (z: number) => string,
  inCol: (z: number) => string,
  n = 24,
): void {
  const at = (r: number, i: number, z: number): P3 => {
    const t = (i / n) * Math.PI;
    return [xc + Math.cos(t) * r, Math.sin(t) * r, z];
  };
  for (const [prof, sg, c] of [
    [outer, 1, col],
    [inner, -1, inCol],
  ] as const)
    for (let j = 0; j + 1 < prof.length; j++) {
      const [r0, z0] = prof[j],
        [r1, z1] = prof[j + 1];
      for (let i = n - 1; i >= 0; i--) {
        const m = ((i + 0.5) / n) * Math.PI,
          nx = Math.cos(m) * (z1 - z0) * sg,
          ny = Math.sin(m) * (z1 - z0) * sg,
          nz = -(r1 - r0) * sg;
        if (nx * s.dx - ny + nz * s.dz <= 0) continue;
        quad(
          s,
          [at(r0, i, z0), at(r0, i + 1, z0), at(r1, i + 1, z1), at(r1, i, z1)],
          tone(c((z0 + z1) / 2), lit(nx, ny, nz)),
        );
      }
    }
  const o = outer[outer.length - 1],
    q = inner[inner.length - 1];
  if (!o || !q) return;
  for (let i = 0; i < n; i++)
    quad(
      s,
      [at(q[0], i, q[1]), at(q[0], i + 1, q[1]), at(o[0], i + 1, o[1]), at(o[0], i, o[1])],
      tone(col(o[1]), 1.12),
    );
}
/** 半分のだ円（切った丸い器の水面）。左の端から右の端へ */
export const halfDisc = (xc: number, r: number, z: number, n = 20): P3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = Math.PI - (i / n) * Math.PI;
    return [xc + Math.cos(t) * r, Math.sin(t) * r, z] as const;
  });
/** 断面の面（x と z）の中を曲がって進む丸い棒。r は点ごとの半径。mouth があれば、先の口をその色で塗る */
export function rod(
  s: Solid,
  line: readonly Pt[],
  r: readonly number[],
  col: string,
  n = 12,
  y = 0,
  mouth?: string,
): void {
  const N = line.map((_, i) => {
    const a = line[Math.max(0, i - 1)],
      b = line[Math.min(line.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
  const at = (i: number, t: number): P3 => [
    line[i][0] + N[i][0] * Math.cos(t) * r[i],
    y + Math.sin(t) * r[i],
    line[i][1] + N[i][1] * Math.cos(t) * r[i],
  ];
  for (let i = 0; i + 1 < line.length; i++)
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2,
        b = ((k + 1) / n) * Math.PI * 2,
        m = (a + b) / 2,
        nx = N[i][0] * Math.cos(m),
        ny = Math.sin(m),
        nz = N[i][1] * Math.cos(m);
      if (nx * s.dx - ny + nz * s.dz <= 0) continue;
      quad(s, [at(i, a), at(i, b), at(i + 1, b), at(i + 1, a)], tone(col, lit(nx, ny, nz)));
    }
  if (!mouth) return;
  const e = line.length - 1,
    ring = Array.from({ length: n }, (_, k) => at(e, (k / n) * Math.PI * 2));
  quad(s, ring, tone(col, 1.15));
  const [cx, cz] = line[e];
  quad(
    s,
    ring.map(([a, b, c]) => [cx + (a - cx) * 0.68, y + (b - y) * 0.68, cz + (c - cz) * 0.68] as const),
    mouth,
    false,
  );
}
/** 半分に切った筒: 奥の内側の壁・上の輪・手前の切り口 */
export function halfPipe(
  s: Solid,
  xc: number,
  r: number,
  t: number,
  z0: number,
  z1: number,
  col: string,
  cut: string,
): void {
  const n = 14,
    at = (q: number, i: number, z: number): P3 => {
      const a = (i / n) * Math.PI;
      return [xc + Math.cos(a) * q, Math.sin(a) * q, z];
    };
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / n) * Math.PI;
    quad(
      s,
      [at(r + t, i, z0), at(r + t, i + 1, z0), at(r + t, i + 1, z1), at(r + t, i, z1)],
      tone(col, lit(Math.cos(a), Math.sin(a), 0)),
    );
  }
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI;
    quad(
      s,
      [at(r, i, z0), at(r, i + 1, z0), at(r, i + 1, z1), at(r, i, z1)],
      tone(col, lit(-Math.cos(a), -Math.sin(a), 0)),
    );
  }
  for (let i = 0; i < n; i++)
    quad(s, [at(r, i, z1), at(r, i + 1, z1), at(r + t, i + 1, z1), at(r + t, i, z1)], tone(col, lit(0, 0, 1)));
  for (const q of [-1, 1])
    quad(
      s,
      [
        [xc + q * r, 0, z0],
        [xc + q * (r + t), 0, z0],
        [xc + q * (r + t), 0, z1],
        [xc + q * r, 0, z1],
      ],
      cut,
    );
}
/** 丸い物が床に落とす影 */
export function shade(s: Solid, xc: number, yc: number, r: number, z: number, a = 0.16): void {
  const { g } = s;
  g.save();
  g.fillStyle = `rgba(20,30,44,${a})`;
  g.beginPath();
  for (let i = 0; i < 40; i++) {
    const t = (i / 40) * TAU;
    g.lineTo(...px(s, [xc + Math.cos(t) * r, yc + Math.sin(t) * r * 0.9, z]));
  }
  g.fill();
  g.restore();
}
/** 床 [左, 右, 手前, 奥] の上に広がった水たまり。床の外には描かない */
export function puddle(
  s: Solid,
  [x0, x1, y0, y1]: readonly [number, number, number, number],
  xc: number,
  yc: number,
  rx: number,
  ry: number,
): void {
  const { g } = s;
  g.save();
  g.beginPath();
  for (const p of [
    [x0, y0, 0],
    [x1, y0, 0],
    [x1, y1, 0],
    [x0, y1, 0],
  ] as P3[])
    g.lineTo(...px(s, p));
  g.clip();
  g.beginPath();
  for (let i = 0; i < 40; i++) {
    const t = (i / 40) * TAU;
    g.lineTo(...px(s, [xc + Math.cos(t) * rx, yc + Math.sin(t) * ry, 0]));
  }
  g.fillStyle = pick('#7fd0de', '#2f93a9');
  g.fill();
  g.restore();
}
/** 床に落ちる影: 底の四角と、光と反対へずらした四角を包む形 */
export function cast(s: Solid, x0: number, x1: number, y0: number, y1: number, h: number, z = 0, a = 0.16): void {
  const { g } = s,
    ox = h * 0.42,
    oy = h * 0.22;
  g.save();
  g.fillStyle = `rgba(20,30,44,${a})`;
  g.beginPath();
  for (const p of [
    [x0, y0, z],
    [x1, y0, z],
    [x1 + ox, y0 + oy, z],
    [x1 + ox, y1 + oy, z],
    [x0 + ox, y1 + oy, z],
    [x0, y1, z],
  ] as P3[])
    g.lineTo(...px(s, p));
  g.fill();
  g.restore();
}

/* ---------- 背景と水 ---------- */
export const WATER = {
  face: (): Stop[] =>
    pick<Stop[]>(
      [
        [0, '#7ed2de'],
        [1, '#43a7bf'],
      ],
      [
        [0, '#2f93a9'],
        [1, '#1a647d'],
      ],
    ),
  top: () => pick('#b5e9ef', '#5cbdcf'),
};
export const solid = (g: G, c: Ctx, dx = 0.42, dz = 0.3): Solid => ({ g, V: c.V, dx, dz });
/** 3D モデルの後ろの丸い明かり */
export function stage(g: G, W: number, H: number): void {
  g.fillStyle = lin(
    g,
    0,
    0,
    0,
    H,
    pick<Stop[]>(
      [
        [0, '#e6eef0'],
        [1, '#f4f4ee'],
      ],
      [
        [0, '#10181f'],
        [1, '#1b242b'],
      ],
    ),
  );
  g.fillRect(0, 0, W, H);
}

/** 容器の水: 奥へ続く水面と、手前の切り口。depth(x) は水面の奥行き */
export function pool3(
  s: Solid,
  mouth: readonly Pt[],
  h: number,
  surf: readonly P3[],
  phase: number,
  o: { amp?: number; hit?: { x: number; w: number }; small: boolean; alpha?: number; end?: string },
): void {
  const { g, V } = s,
    wp = clipBelow(mouth, h);
  if (wp.length < 3) return;
  const xs = wp.map((p) => p[0]),
    xl = V.X(Math.min(...xs)),
    xr = V.X(Math.max(...xs)),
    yt = V.Z(h),
    yb = V.Z(Math.min(...wp.map((p) => p[1])));
  if (yb - yt < 0.5) return;
  g.save();
  g.globalAlpha = 0.93;
  g.beginPath();
  for (const p of surf) g.lineTo(...px(s, p));
  g.closePath();
  g.fillStyle = WATER.top();
  g.fill();
  if (!o.small) {
    /* 水面の照り返し */
    g.clip();
    const ys = surf.map((p) => px(s, p)[1]),
      top = Math.min(...ys);
    g.strokeStyle = '#ffffff';
    g.lineCap = 'round';
    g.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const y = top + ((yt - top) * (i + 0.8)) / 5.4,
        x = xl + (xr - xl) * ((i * 0.37 + 0.18 + Math.sin(phase * 0.2 + i) * 0.02) % 0.9) + (yt - y) * 1.2;
      g.globalAlpha = 0.65;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (xr - xl) * 0.13, y);
      g.stroke();
    }
  }
  g.restore();
  g.save();
  path(g, V, mouth);
  g.clip();
  const edge = (): void => {
    g.beginPath();
    for (let x = xl - 2; x <= xr + 2; x += o.small ? 5 : 3)
      g.lineTo(x, yt + (o.small ? 0 : wave(x, phase, Math.min(o.amp ?? 0.8, (yb - yt) * 0.12), o.hit)));
  };
  edge();
  g.lineTo(xr + 2, yb + 2);
  g.lineTo(xl - 2, yb + 2);
  g.closePath();
  g.globalAlpha = o.alpha ?? 0.86;
  g.fillStyle = lin(g, 0, yt, 0, yb, o.end ? [WATER.face()[0], [0.8, o.end]] : WATER.face());
  g.fill();
  g.globalAlpha = 1;
  edge();
  g.strokeStyle = COL.ch2;
  g.lineWidth = o.small ? 1 : 2.2;
  g.stroke();
  g.restore();
}
export const rectSurf = (x0: number, x1: number, h: number, y1: number): P3[] => [
  [x0, 0, h],
  [x1, 0, h],
  [x1, y1, h],
  [x0, y1, h],
];

/* ---------- ガラスの水槽 ---------- */
export interface Glass {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** 奥行き */
  D: number;
}
/** 手前で切ったガラスの水槽の、水より奥の面（奥の板・左の板） */
export function glassBack(s: Solid, { x0, x1, z0, z1, D }: Glass, back: string): void {
  quad(
    s,
    [
      [x0, D, z0],
      [x1, D, z0],
      [x1, D, z1],
      [x0, D, z1],
    ],
    back,
    false,
  );
  quad(
    s,
    [
      [x0, 0, z0],
      [x0, D, z0],
      [x0, D, z1],
      [x0, 0, z1],
    ],
    tone(back, 0.86),
    false,
  );
}
/** 水槽の水: 水面・手前の切り口・右の面 */
export function glassWater(s: Solid, b: Glass, h: number, phase: number, small: boolean, amp = 0.6): void {
  const { x0, x1, z0, D } = b;
  if (h <= z0) return;
  s.g.save();
  s.g.globalAlpha = 0.8;
  quad(
    s,
    [
      [x1, 0, z0],
      [x1, D, z0],
      [x1, D, h],
      [x1, 0, h],
    ],
    pick('#3b93ac', '#14566d'),
    false,
  );
  s.g.restore();
  pool3(
    s,
    [
      [x0, z0],
      [x1, z0],
      [x1, z0 + (b.z1 - z0) * 1.2],
      [x0, z0 + (b.z1 - z0) * 1.2],
    ],
    h,
    rectSurf(x0, x1, h, D),
    phase,
    { amp, small, alpha: 0.72 },
  );
}
/** 水槽の角の線と、右の板のつや。水の後に描く */
export function glassEdge(s: Solid, { x0, x1, z0, z1, D }: Glass, w: number): void {
  const { g } = s,
    go = (a: P3, ...r: P3[]): void => {
      g.moveTo(...px(s, a));
      for (const p of r) g.lineTo(...px(s, p));
    };
  g.save();
  g.globalAlpha = 0.16;
  quad(
    s,
    [
      [x1, 0, z0],
      [x1, D, z0],
      [x1, D, z1],
      [x1, 0, z1],
    ],
    '#ffffff',
    false,
  );
  g.globalAlpha = 0.75;
  g.lineJoin = 'round';
  g.strokeStyle = pick('#8399a5', '#a5b7c0');
  g.lineWidth = w * 0.55;
  g.beginPath();
  go([x1, D, z0], [x1, D, z1]);
  go([x1, 0, z0], [x1, D, z0]);
  g.stroke();
  g.globalAlpha = 1;
  g.lineWidth = w;
  g.beginPath();
  go([x0, 0, z1], [x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x1, D, z1], [x0, D, z1], [x0, 0, z1]);
  g.stroke();
  g.restore();
}
