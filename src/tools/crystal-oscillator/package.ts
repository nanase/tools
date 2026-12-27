/**
 * 水晶とセラミック発振子の立体。手前を切って、中で震える板を見せる。
 * 座標は X 右・Y 手前・Z 上で、部品の中央の底が原点。長さの単位は部品ごとに違う（設計文書の「水晶の立体」）
 */
import type { Mesh, V3 } from '@lib/gfx/mesh';
import type { Crystal } from './crystals';

export type Pack = 'can' | 'fork' | 'smd' | 'ceramic';
export const packOf = (x: Crystal): Pack =>
  x.id === 'k32' ? 'fork' : x.id === 'm40' ? 'smd' : x.id.startsWith('cer') ? 'ceramic' : 'can';

const STEEL = '#aab3b9',
  INNER = '#7f898f',
  CUT = '#e9edef',
  TIN = '#c6ced4',
  QUARTZ = '#93c6d6',
  QLINE = '#3f7486',
  GOLD = '#dcae4c',
  GLASS = '#27414d';

type P = readonly [x: number, y: number, nx: number, ny: number];
const UP: V3 = [0, 0, 1],
  FRONT: V3 = [0, 1, 0];

/** 両端が半円の輪郭（反時計回りの一周）。cut を渡すと y = cut の点を必ず含める */
function stadium(L: number, D: number, cut = 0): P[] {
  const out: P[] = [],
    e = L - D,
    c = Math.asin(Math.max(-1, Math.min(1, cut / D))),
    q = Math.PI / 2,
    /* 切る点は、大きさの違う輪郭でも同じ番号に置く（内と外の輪郭を番号でつなぐ） */
    as = Array.from({ length: 15 }, (_, i) => (i < 6 ? -q + ((c + q) * i) / 6 : c + ((q - c) * (i - 6)) / 8));
  for (const a of as) out.push([e + D * Math.cos(a), D * Math.sin(a), Math.cos(a), Math.sin(a)]);
  for (const a of [...as].reverse()) out.push([-e - D * Math.cos(a), D * Math.sin(a), -Math.cos(a), Math.sin(a)]);
  return out;
}

/** 左右の足の先の高さ */
export type Foot = readonly [number, number];

class Kit {
  constructor(
    readonly m: Mesh,
    private readonly ox = 0,
    private readonly oy = 0,
  ) {}
  at(x: number, y: number, z: number): V3 {
    return [x + this.ox, y + this.oy, z];
  }
  box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: string, e = 0): void {
    this.m.box(x0 + this.ox, y0 + this.oy, x1 + this.ox, y1 + this.oy, z0, z1, c, e);
  }
  tube(ps: readonly V3[], r: number, c: string): void {
    this.m.tube(
      ps.map((p) => this.at(...p)),
      r,
      c,
      10,
    );
  }
  /** 輪郭に沿った壁。高さは点ごと。inn なら内側から見える面 */
  wall(ps: readonly P[], z0: number, z1: (p: P) => number, c: string, inn = false): void {
    const s = inn ? -1 : 1;
    ps.forEach((p, i) => {
      const q = ps[(i + 1) % ps.length] as P,
        /* 切った所で高さが変わる辺は、低いほうにそろえる */
        mid: P = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0, 0],
        h = z1(mid);
      const a = this.at(p[0], p[1], z0),
        b = this.at(q[0], q[1], z0),
        d = this.at(q[0], q[1], h),
        e = this.at(p[0], p[1], h),
        n: V3 = [p[2] * s, p[3] * s, 0],
        k: V3 = [q[2] * s, q[3] * s, 0];
      this.m.tri(a, b, d, n, k, k, c);
      this.m.tri(a, d, e, n, k, n, c);
    });
  }
  /** 2 つの輪郭の間の平らな輪（高さは点ごと） */
  ring(o: readonly P[], i: readonly P[], z: (p: P) => number, c: string): void {
    o.forEach((p, k) => {
      const j = (k + 1) % o.length,
        q = o[j] as P,
        r = i[j] as P,
        t = i[k] as P,
        h = z([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0, 0]);
      this.m.quad(
        this.at(p[0], p[1], h),
        this.at(q[0], q[1], h),
        this.at(r[0], r[1], h),
        this.at(t[0], t[1], h),
        c,
        UP,
      );
    });
  }
  /** 輪郭の中を塗る（keep の側だけ） */
  lid(ps: readonly P[], z: number, c: string, keep: (p: P) => boolean = () => true): void {
    const qs = ps.filter(keep),
      o = qs[0] as P;
    for (let i = 1; i + 1 < qs.length; i++) {
      const [a, b] = [qs[i], qs[i + 1]] as [P, P];
      this.m.tri(this.at(o[0], o[1], z), this.at(a[0], a[1], z), this.at(b[0], b[1], z), UP, UP, UP, c);
    }
  }
  /** 手前を向いた四角（切り口） */
  face(x0: number, x1: number, y: number, z0: number, z1: number, c: string): void {
    this.m.quad(this.at(x0, y, z0), this.at(x1, y, z0), this.at(x1, y, z1), this.at(x0, y, z1), c, FRONT);
  }
  disc(x: number, y: number, z: number, r: number, c: string): void {
    this.m.disc(x + this.ox, y + this.oy, z, r, c, 20, true);
  }
}

/**
 * 震える板。x に沿って細かく分け、頂点を動かして曲げる。
 * 厚みの向きは up なら Z、そうでなければ Y。t は厚み、w は幅の半分
 */
function plate(
  k: Kit,
  L: number,
  w: number,
  t: number,
  z: number,
  up: boolean,
  col: string,
  line: string,
  el: number,
  /** 表の電極を引き出す向き（端の側と、幅の範囲） */
  lead: readonly [side: number, b0: number, b1: number] = [1, -w * 0.32, w * 0.32],
) {
  const { m } = k,
    N = 26,
    /* 板の中の (x, 幅, 厚み) を世界へ */
    at = (x: number, b: number, h: number) => (up ? k.at(x, b, z + h) : k.at(x, h, z - b)),
    /* 立てた板は暗くなりすぎるので、少し上を向いた面として塗る */
    top: V3 = up ? UP : [0, 0.75, 0.66],
    side: V3 = up ? FRONT : UP,
    strip = (x0: number, x1: number, b0: number, b1: number, h: number, c: string, n = N) => {
      for (let i = 0; i < n; i++) {
        const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
        m.quad(at(a, b0, h), at(b, b0, h), at(b, b1, h), at(a, b1, h), c, top);
      }
    },
    h = t / 2;
  m.gloss = 0.9;
  strip(-L, L, -w, w, h, col);
  /* 見える側の横の面 */
  const s = up ? w : -w;
  for (let i = 0; i < N; i++) {
    const [a, b] = [-L + (2 * L * i) / N, -L + (2 * L * (i + 1)) / N];
    m.quad(at(a, s, -h), at(b, s, -h), at(b, s, h), at(a, s, h), col, side);
  }
  for (const e of [-1, 1])
    m.quad(at(e * L, -w, -h), at(e * L, w, -h), at(e * L, w, h), at(e * L, -w, h), col, [e, 0, 0]);
  /* ずれが分かるように、横の面に厚みの向きの線を引く */
  m.gloss = 0;
  const s1 = up ? w + 0.15 : -w - 0.15;
  for (let x = -L + 6; x < L; x += 6)
    m.quad(at(x - 0.45, s1, -h), at(x + 0.45, s1, -h), at(x + 0.45, s1, h), at(x - 0.45, s1, h), line, side);
  /* 電極と、端への引き出し */
  m.gloss = 0.8;
  strip(-el, el, -w * 0.8, w * 0.8, h + 0.3, GOLD, 14);
  strip(lead[0] < 0 ? -L + 0.5 : el, lead[0] < 0 ? -el : L - 0.5, lead[1], lead[2], h + 0.3, GOLD, 8);
  /* 裏の電極は、横の面の下の縁に見える分だけ */
  const e0 = up ? w * 0.8 : -w * 0.8;
  for (let i = 0; i < 10; i++) {
    const [a, b] = [-el + (el * i) / 5, -el + (el * (i + 1)) / 5];
    m.quad(at(a, e0, -h - 0.9), at(b, e0, -h - 0.9), at(b, e0, -h), at(a, e0, -h), GOLD, side);
  }
}

/** 缶の中で、足の先と板の端の支えをつなぐ金属の高さ */
export const STRAP = 11.4;
/** 測定点 5 の引き出し線が指す、震える位置 */
export const TIP: Record<Pack, V3> = {
  can: [9, -5, 24],
  fork: [7, -28, 19.5],
  smd: [8, -5, 15.6],
  ceramic: [4, 4, 26],
};

/** 震え方: 1 は厚みの向き n に沿って表と裏が逆へずれる（中央の l の範囲）、2 は o より奥の 2 本の足が開閉する（長さ l） */
export interface Bend {
  mode: 1 | 2;
  o: V3;
  n: V3;
  l: number;
  /** ずれの大きさの上限 */
  amp: number;
}
/** 部品の形に合わせた置き方 */
export interface Fit {
  /** 足の位置 */
  pins: readonly [V3, V3];
  /** 震え方 */
  bend: Bend;
}

/* ---------- HC-49/S: 上から見て両端の丸い、背の低い金属の缶 ---------- */
function can(m: Mesh, live: Mesh, foot: Foot): Fit {
  const k = new Kit(m),
    q = new Kit(live),
    yc = -7,
    Z = 34,
    low = 8,
    z = 21,
    hi = (p: P) => (p[1] < yc ? Z - 2.4 : low),
    fl = stadium(55, 23.2),
    o = stadium(51.5, 19, yc),
    i = stadium(49.6, 17.1, yc);
  m.gloss = 0.7;
  k.wall(fl, 0.6, () => 4, STEEL);
  k.lid(fl, 4, STEEL);
  m.gloss = 0.1;
  k.lid(i, 4.4, '#59646b');
  for (const s of [-1, 1]) k.disc(s * 24.4, 0, 4.7, 7, GLASS);
  m.gloss = 0.75;
  k.wall(o, 4, hi, STEEL);
  m.gloss = 0.3;
  k.wall(i, 4.4, hi, INNER, true);
  /* 低く切った壁の上の面 */
  m.gloss = 0.2;
  k.ring(o, i, (p) => (p[1] < yc ? 4 : low), CUT);
  /* 残した天井: 縁の丸みと上の面 */
  const cap = stadium(49.4, 16.9, yc),
    back = (p: P) => p[1] <= yc + 1e-6;
  m.gloss = 0.75;
  o.forEach((p, j) => {
    const n = (j + 1) % o.length,
      a = o[n] as P,
      b = cap[n] as P,
      c = cap[j] as P;
    if (!back(p) || !back(a)) return;
    const u = (r: P): V3 => [r[2] * 0.7, r[3] * 0.7, 0.71];
    m.tri(k.at(p[0], p[1], Z - 2.4), k.at(a[0], a[1], Z - 2.4), k.at(b[0], b[1], Z), u(p), u(a), UP, STEEL);
    m.tri(k.at(p[0], p[1], Z - 2.4), k.at(b[0], b[1], Z), k.at(c[0], c[1], Z), u(p), UP, UP, STEEL);
  });
  k.lid(cap, Z, STEEL, back);
  /* 切り口 */
  m.gloss = 0;
  const xo = Math.max(...o.filter((p) => Math.abs(p[1] - yc) < 1e-6).map((p) => p[0])),
    xi = Math.max(...i.filter((p) => Math.abs(p[1] - yc) < 1e-6).map((p) => p[0]));
  for (const s of [-1, 1]) k.face(Math.min(s * xo, s * xi), Math.max(s * xo, s * xi), yc, low, Z - 1.6, CUT);
  k.face(-xi, xi, yc, Z - 2.2, Z, CUT);
  /* 足と、水晶片の端をはさむ支え */
  m.gloss = 0.6;
  for (const s of [-1, 1]) {
    k.tube(
      [
        [s * 24.4, 0, foot[s < 0 ? 0 : 1]],
        [s * 24.4, 0, STRAP],
      ],
      2.1,
      TIN,
    );
    const X = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]),
      [a0, a1] = X(21.5, 45),
      [b0, b1] = X(33.5, 45),
      [c0, c1] = X(43.2, 45);
    k.box(a0, -5, a1, 8, STRAP, STRAP + 1.8, TIN);
    k.box(c0, -5, c1, 8, STRAP + 1.8, z + 3, TIN);
    for (const y of [-1, 1]) k.box(b0, y * 5 - 1.8, b1, y * 5 + 1.8, z + 3, z + 4.4, TIN);
  }
  plate(q, 42, 10, 5, z, true, QUARTZ, QLINE, 17);
  return {
    pins: [
      [-24.4, 0, 0],
      [24.4, 0, 0],
    ],
    bend: { mode: 1, o: k.at(0, 0, z), n: [0, 0, 1 / 2.5], l: 24, amp: 4.2 },
  };
}

/* ---------- 音叉型: 寝かせた円筒の缶。足は手前へ出る ---------- */
function fork(m: Mesh, live: Mesh, foot: Foot): Fit {
  const k = new Kit(m),
    q = new Kit(live),
    R = 16,
    r = 14.2,
    z = 17,
    /* 手前の栓・切った範囲・奥の閉じた所 */
    y1 = 34,
    y0 = -40,
    ys = -32,
    n = 24,
    half = (rad: number, a: number, b: number, c: string, inn: boolean) => {
      for (let i = 0; i < n; i++) {
        const P = (j: number): [number, number] => {
            const t = Math.PI + (j / n) * Math.PI;
            return [Math.cos(t), Math.sin(t)];
          },
          [c0, s0] = P(i),
          [c1, s1] = P(i + 1),
          g = inn ? -1 : 1,
          N0: V3 = [c0 * g, 0, s0 * g],
          N1: V3 = [c1 * g, 0, s1 * g];
        m.tri(
          k.at(c0 * rad, a, z + s0 * rad),
          k.at(c1 * rad, a, z + s1 * rad),
          k.at(c1 * rad, b, z + s1 * rad),
          N0,
          N1,
          N1,
          c,
        );
        m.tri(
          k.at(c0 * rad, a, z + s0 * rad),
          k.at(c1 * rad, b, z + s1 * rad),
          k.at(c0 * rad, b, z + s0 * rad),
          N0,
          N1,
          N0,
          c,
        );
      }
    };
  m.gloss = 0.75;
  half(R, ys, y1 - 8, STEEL, false);
  m.gloss = 0.25;
  half(r, ys, y1 - 8, INNER, true);
  m.gloss = 0;
  for (const s of [-1, 1])
    m.quad(k.at(s * R, ys, z), k.at(s * r, ys, z), k.at(s * r, y1 - 8, z), k.at(s * R, y1 - 8, z), CUT, UP);
  /* 奥の閉じた所は丸ごと残す */
  m.gloss = 0.75;
  m.spin(
    k.at(0, 0, z),
    'y',
    [
      [y0 - 4, 0, STEEL],
      [y0 - 4, R * 0.7, STEEL],
      [y0 - 2.4, R * 0.92, STEEL],
      [y0 + 1, R, STEEL],
      [ys, R, STEEL],
      [ys, R, CUT],
      [ys, r, INNER],
      [ys - 0.1, 0, INNER],
    ],
    36,
  );
  /* 手前の栓と足 */
  m.spin(
    k.at(0, 0, z),
    'y',
    [
      [y1 - 8, 0, '#4b565d'],
      [y1 - 8, R, STEEL],
      [y1, R, STEEL],
      [y1, R * 0.8, STEEL],
      [y1 + 0.1, R * 0.78, GLASS],
      [y1 + 0.1, 0, GLASS],
    ],
    36,
  );
  m.gloss = 0.6;
  for (const s of [-1, 1]) {
    k.tube(
      [
        [s * 5, y1 - 14, z],
        [s * 5, y1 + 5, z],
        [s * 10, y1 + 10, z - 2],
        [s * 17, y1 + 13, z - 7],
        [s * 19, y1 + 14, z - 12],
        [s * 19, y1 + 14, foot[s < 0 ? 0 : 1]],
      ],
      1.7,
      TIN,
    );
    k.box(s * 5 - 2.6, y1 - 17, s * 5 + 2.6, y1 - 9, z - 0.5, z + 3.6, TIN, 1);
  }
  /* 音叉: 根元から奥へ 2 本の足 */
  const { m: v } = q,
    base = 3,
    tip = -30,
    root = y1 - 10,
    w = 11,
    /* 足の間隔の半分。閉じたときに触れないよう、曲げの大きさより広くする */
    gap = 3.4,
    h = 2,
    rows = 14;
  const slab = (x0: number, x1: number, a: number, b: number, cnt: number, zz: number, c: string, sides: boolean) => {
    for (let i = 0; i < cnt; i++) {
      const [p, s] = [a + ((b - a) * i) / cnt, a + ((b - a) * (i + 1)) / cnt];
      v.quad(q.at(x0, p, zz), q.at(x1, p, zz), q.at(x1, s, zz), q.at(x0, s, zz), c, UP);
      if (!sides) continue;
      for (const [x, nx] of [
        [x0, -1],
        [x1, 1],
      ] as const)
        v.quad(q.at(x, p, zz - 2 * h), q.at(x, s, zz - 2 * h), q.at(x, s, zz), q.at(x, p, zz), '#6fa9bb', [nx, 0, 0]);
    }
    if (sides)
      v.quad(q.at(x0, b, zz - 2 * h), q.at(x1, b, zz - 2 * h), q.at(x1, b, zz), q.at(x0, b, zz), '#6fa9bb', FRONT);
  };
  v.gloss = 0.9;
  slab(-w, w, base, root, 2, z + h, QUARTZ, true);
  for (const s of [-1, 1])
    slab(Math.min(s * gap, s * w), Math.max(s * gap, s * w), tip, base, rows, z + h, QUARTZ, true);
  v.gloss = 0.8;
  for (const s of [-1, 1]) {
    slab(Math.min(s * 5.1, s * 9.3), Math.max(s * 5.1, s * 9.3), tip + 5, base + 2, rows, z + h + 0.3, GOLD, false);
    slab(Math.min(s * 2.6, s * 9.3), Math.max(s * 2.6, s * 9.3), base + 2, root - 1, 2, z + h + 0.3, GOLD, false);
  }
  return {
    pins: [
      [-19, y1 + 14, 0],
      [19, y1 + 14, 0],
    ],
    bend: { mode: 2, o: k.at(0, base, z), n: UP, l: base - tip, amp: 2.9 },
  };
}

/* ---------- 3225 の表面実装: セラミックの箱と金属のふた ---------- */
function smd(m: Mesh, live: Mesh): Fit {
  const k = new Kit(m),
    X = 40,
    Y = 31,
    t = 6,
    H = 20,
    yc = -15,
    CER = '#5b5048',
    IN = '#453c36';
  /* 四隅の端子 */
  m.gloss = 0.6;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) k.box(sx * 30 - 11, sy * 23 - 10, sx * 30 + 11, sy * 23 + 10, 0.2, 2, GOLD);
  m.gloss = 0.15;
  k.box(-X, -Y, X, Y, 2, 6, CER);
  k.box(-X, -Y, -X + t, Y, 6, H, CER);
  k.box(X - t, -Y, X, Y, 6, H, CER);
  k.box(-X + t, -Y, X - t, -Y + t, 6, H, CER);
  /* 手前の壁は低く切る */
  k.box(-X + t, Y - t, X - t, Y, 6, 10, CER);
  m.gloss = 0;
  m.quad(
    k.at(-X + t, -Y + t, 6.2),
    k.at(X - t, -Y + t, 6.2),
    k.at(X - t, Y - t, 6.2),
    k.at(-X + t, Y - t, 6.2),
    IN,
    UP,
  );
  k.face(-X, -X + t, Y + 0.1, 10, H, '#8a7a6d');
  k.face(X - t, X, Y + 0.1, 10, H, '#8a7a6d');
  m.quad(
    k.at(-X + t, Y - t, 10.1),
    k.at(X - t, Y - t, 10.1),
    k.at(X - t, Y, 10.1),
    k.at(-X + t, Y, 10.1),
    '#8a7a6d',
    UP,
  );
  /* 封止の金属の輪と、奥に残したふた */
  m.gloss = 0.7;
  for (const s of [-1, 1]) k.box(s * (X - 3.2) - 1.7, -Y + 2, s * (X - 3.2) + 1.7, Y - 1, H, H + 0.8, GOLD);
  k.box(-X + 1.5, -Y + 1.5, X - 1.5, yc, H + 0.8, H + 3.2, STEEL, 0.6);
  m.gloss = 0;
  k.face(-X + 1.5, X - 1.5, yc + 0.1, H + 0.8, H + 3, CUT);
  /* 棚と導電性の接着剤（左の短い辺の 2 か所） */
  m.gloss = 0.5;
  k.box(-X + t, -25, -X + t + 9, 19, 6.2, 10.4, CER);
  /* 右奥の端子からは、奥の壁ぎわの棚の配線を通って左へ来る */
  k.box(-X + t, -25, X - t, -16, 6.2, 10.4, CER);
  k.box(-X + t + 1, -22.5, X - t, -18, 10.4, 10.8, GOLD);
  k.box(-X + t + 1, -18, -X + t + 6, -12, 10.4, 10.8, GOLD);
  for (const y of [-9, 11]) {
    k.box(-X + t, y - 6, -X + t + 9, y + 6, 10.4, 10.8, GOLD);
    m.spin(k.at(-X + t + 5.5, y, 0), 'z', [
      [10.8, 4.6, '#b7bcc0'],
      [13.6, 4, '#b7bcc0'],
      [16.4, 2.4, '#b7bcc0'],
      [17, 0, '#b7bcc0'],
    ]);
  }
  plate(new Kit(live, 1, 1), 31, 14, 3.4, 13.5, true, QUARTZ, QLINE, 14, [-1, -11.2, -5]);
  return {
    pins: [
      [-30, 23, 0],
      [30, -23, 0],
    ],
    bend: { mode: 1, o: k.at(3, 1, 13.5), n: [0, 0, 1 / 1.7], l: 16, amp: 3 },
  };
}

/* ---------- セラミック発振子: 樹脂で包んだ立つ部品 ---------- */
function ceramic(m: Mesh, live: Mesh, foot: Foot): Fit {
  const k = new Kit(m),
    RES = '#d9b98c',
    RCUT = '#f0dcbb',
    HOL = '#8b6c48',
    L = 38,
    D = 14,
    z0 = 9,
    z1 = 48,
    low = 15,
    yc = -3,
    zc = 30,
    hi = (p: P) => (p[1] < yc ? z1 - 5 : low),
    o = stadium(L, D, yc),
    i = stadium(L - 5, D - 5, yc),
    cap = stadium(L - 5, D - 5, yc),
    back = (p: P) => p[1] <= yc + 1e-6;
  m.gloss = 0.5;
  for (const s of [-1, 1])
    k.tube(
      [
        [s * 22, 0, z0 + 2],
        [s * 22, 0, foot[s < 0 ? 0 : 1]],
      ],
      1.9,
      TIN,
    );
  m.gloss = 0.35;
  k.wall(o, z0, hi, RES);
  m.gloss = 0;
  k.ring(o, i, (p) => (p[1] < yc ? z0 : low), RCUT);
  k.lid(i, low - 3, HOL);
  k.wall(i, low - 3, (p) => (p[1] < yc ? z1 - 5 : low), HOL, true);
  m.gloss = 0.35;
  o.forEach((p, j) => {
    const n = (j + 1) % o.length,
      a = o[n] as P,
      b = cap[n] as P,
      c = cap[j] as P;
    if (!back(p) || !back(a)) return;
    const u = (r: P): V3 => [r[2] * 0.75, r[3] * 0.75, 0.66];
    m.tri(k.at(p[0], p[1], z1 - 5), k.at(a[0], a[1], z1 - 5), k.at(b[0], b[1], z1), u(p), u(a), UP, RES);
    m.tri(k.at(p[0], p[1], z1 - 5), k.at(b[0], b[1], z1), k.at(c[0], c[1], z1), u(p), UP, UP, RES);
  });
  k.lid(cap, z1, RES, back);
  /* 切り口 */
  const at = (ps: P[]) => Math.max(...ps.filter((p) => Math.abs(p[1] - yc) < 1e-6).map((p) => p[0])),
    [xo, xi] = [at(o), at(i)];
  for (const s of [-1, 1]) k.face(Math.min(s * xo, s * xi), Math.max(s * xo, s * xi), yc, low, z1 - 4.6, RCUT);
  k.face(-xi, xi, yc, z1 - 5, z1, RCUT);
  /* 圧電セラミックスの板の両端を、足の先の金属が持つ */
  m.gloss = 0.6;
  for (const s of [-1, 1]) {
    const X = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]),
      [a0, a1] = X(20, 24),
      [b0, b1] = X(20, 31);
    k.box(a0, -1.5, a1, 1.5, low - 3, zc - 6, TIN);
    k.box(b0, -2.4, b1, 6.4, zc - 9.6, zc - 7.6, TIN);
    k.box(b0 + (s > 0 ? 6 : 0), 5, b1 - (s > 0 ? 0 : 6), 6.6, zc - 8, zc + 5, TIN);
  }
  plate(new Kit(live, 0, 2), 30, 7.4, 4, zc, false, '#fbf6e8', '#a49c86', 11);
  return {
    pins: [
      [-22, 0, 0],
      [22, 0, 0],
    ],
    bend: { mode: 1, o: k.at(0, 2, zc), n: [0, 1 / 2, 0], l: 16, amp: 2.8 },
  };
}

const MAKE: Record<Pack, (m: Mesh, live: Mesh, foot: Foot) => Fit> = {
  can,
  fork,
  smd,
  ceramic,
};
/** 部品の形を作る。m は動かない所、live は震える板、foot は足の先の高さ */
export const build = (p: Pack, m: Mesh, live: Mesh, foot: Foot): Fit => MAKE[p](m, live, foot);
