/** 場所の立体: 障害物（家具・車）・木・路地の建物・部屋とホールの壁。寸法は [m]、床が z = 0 */
import { xorshift32 } from '@lib/num/rng';
import { At, type Mesh, type RGB, rgb, tone } from './mesh';
import { type Obstacle, type Place, TREES } from './model';

const WOOD = rgb('#85593b'),
  WOOD2 = rgb('#62432e'),
  DARK = rgb('#3a3f45'),
  WHITE = rgb('#d3d4cd'),
  METAL = rgb('#a9b0b3'),
  GLASS = rgb('#5d7c8a');
const O = new At();

/* ---------- 障害物 ---------- */

/** 家具の正面の向き。壁に背を向け、部屋の内側を向く（0 = 手前、1 = 右、2 = 奥、3 = 左）。背が見えるだけになるので、手前の壁は選びにくくする */
export function facing(o: Obstacle, place: Place): 0 | 1 | 2 | 3 {
  const gap = [
      place.d / 2 - (o.y + o.d / 2),
      o.x - o.w / 2 + place.w / 2,
      o.y - o.d / 2 + place.d / 2 + 0.25,
      place.w / 2 - (o.x + o.w / 2),
    ],
    wide = o.w > o.d * 1.15,
    deep = o.d > o.w * 1.15;
  if (wide) return gap[0] <= gap[2] ? 0 : 2;
  if (deep) return gap[1] <= gap[3] ? 1 : 3;
  let best: 0 | 1 | 2 | 3 = 0;
  for (const i of [1, 2, 3] as const) if (gap[i] < gap[best]) best = i;
  return best;
}

const BOOKS = ['#8f4a40', '#c19a52', '#4d6d79', '#6f7f52', '#b5a88c', '#6a5a74', '#a8653c', '#42535f'].map(rgb);

/** 本棚。正面（−y）へ棚板と本を見せる */
function shelf(m: Mesh, at: At, w: number, d: number, h: number, seed: number): void {
  const t = Math.min(0.05, w / 8),
    y0 = -d / 2,
    y1 = d / 2;
  m.box(at, -w / 2, w / 2, y1 - Math.min(0.03, d / 4), y1, 0, h, WOOD2);
  m.box(at, -w / 2, -w / 2 + t, y0, y1, 0, h, WOOD);
  m.box(at, w / 2 - t, w / 2, y0, y1, 0, h, WOOD);
  m.box(at, -w / 2, w / 2, y0, y1, h - t, h, WOOD, tone(WOOD, 1.08));
  m.box(at, -w / 2, w / 2, y0, y1, 0, Math.min(0.08, h / 4), WOOD2);
  const rows = Math.max(1, Math.min(9, Math.round(h / 0.4))),
    r = xorshift32(seed + 11);
  for (let k = 0; k < rows; k++) {
    const z = 0.08 + ((h - 0.08) * k) / rows,
      hh = (h - 0.08) / rows - t;
    if (k) m.box(at, -w / 2 + t, w / 2 - t, y0, y1, z - t * 0.6, z, WOOD);
    let x = -w / 2 + t + 0.01;
    const end = w / 2 - t - 0.01,
      gap = r() * 0.7 + 0.1;
    while (x < end) {
      const b = Math.max(w / 40, 0.035 + r() * 0.045);
      if (x + b > end) break;
      const at01 = (x + w / 2) / w;
      if (at01 > gap && at01 < gap + 0.14) {
        x += b;
        continue;
      }
      m.box(
        at,
        x,
        x + b * 0.92,
        y0 + d * 0.12,
        y0 + d * 0.75,
        z,
        z + hh * (0.62 + r() * 0.28),
        BOOKS[Math.floor(r() * BOOKS.length)],
      );
      x += b;
    }
  }
}

function sofa(m: Mesh, at: At, w: number, d: number, h: number): void {
  const c = rgb('#5f7f86'),
    c2 = tone(c, 1.13),
    arm = Math.min(0.2, w * 0.14),
    seat = h * 0.52,
    r = Math.min(0.06, d * 0.12, h * 0.15),
    back = Math.min(0.25, d * 0.3);
  m.box(at, -w / 2 + 0.05, w / 2 - 0.05, -d / 2 + 0.05, d / 2 - 0.05, 0, h * 0.1, DARK);
  m.soft(at, -w / 2, w / 2, -d / 2 + 0.03, d / 2, h * 0.08, seat * 0.72, r, c);
  m.soft(at, -w / 2, w / 2, d / 2 - back, d / 2, h * 0.08, h, r, c);
  for (const s of [-1, 1])
    m.soft(at, s < 0 ? -w / 2 : w / 2 - arm, s < 0 ? -w / 2 + arm : w / 2, -d / 2, d / 2, h * 0.08, h * 0.74, r, c);
  const n = Math.max(1, Math.round((w - 2 * arm) / 0.75)),
    cw = (w - 2 * arm) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + arm + i * cw;
    m.soft(at, x + 0.01, x + cw - 0.01, -d / 2 - 0.01, d / 2 - back, seat * 0.7, seat, r, c2);
    m.soft(at, x + 0.02, x + cw - 0.02, d / 2 - back - 0.1, d / 2 - back + 0.05, seat, h * 0.96, r, c2);
  }
}

function table(m: Mesh, at: At, w: number, d: number, h: number): void {
  const t = Math.min(0.05, h * 0.15),
    l = Math.min(0.07, w * 0.12, d * 0.12);
  m.box(at, -w / 2, w / 2, -d / 2, d / 2, h - t, h, WOOD, tone(WOOD, 1.12));
  /* 天板の継ぎ目 */
  for (let i = 1; i < 4; i++)
    m.box(at, -w / 2, w / 2, -d / 2 + (d * i) / 4 - 0.006, -d / 2 + (d * i) / 4 + 0.006, h, h + 0.002, WOOD2);
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const cx = x * (w / 2 - l),
        cy = y * (d / 2 - l);
      m.box(at, cx - l / 2, cx + l / 2, cy - l / 2, cy + l / 2, 0, h - t, WOOD2);
    }
  if (w > 0.7 && d > 0.45) {
    m.post(at, w * 0.22, d * 0.12, 0.05, h, h + 0.1, rgb('#c9cbc2'), 0.055, 12, rgb('#6b4a36'));
    m.box(
      at.move(-w * 0.16, -d * 0.05, h).turn(0.25),
      -0.15,
      0.15,
      -0.1,
      0.1,
      0.002,
      0.03,
      rgb('#7a8f6a'),
      rgb('#8da27b'),
    );
  }
}

/** 仕切り。長い向きに沿って板を並べ、枠を付ける */
function screen(m: Mesh, at: At, w: number, d: number, h: number): void {
  const n = Math.max(1, Math.round(w / 1)),
    c = rgb('#c2b69c');
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + (w * i) / n,
      x1 = -w / 2 + (w * (i + 1)) / n,
      f = Math.min(0.05, (x1 - x0) * 0.12);
    m.box(at, x0, x1, -d / 2, d / 2, 0, h, WOOD, rgb('#cdc2a8'));
    for (const s of [-1, 1]) {
      const y = s * (d / 2 + 0.004);
      m.box(
        at,
        x0 + f,
        x1 - f,
        Math.min(y, 0),
        Math.max(y, 0),
        Math.min(0.12, h * 0.1),
        h - Math.min(0.08, h * 0.1),
        c,
      );
    }
  }
}

function fridge(m: Mesh, at: At, w: number, d: number, h: number): void {
  const r = Math.min(0.03, w * 0.1),
    y = -d / 2;
  m.soft(at, -w / 2, w / 2, y + 0.05, d / 2, 0.03, h, r, WHITE);
  m.box(at, -w / 2 + 0.03, w / 2 - 0.03, y + 0.07, d / 2 - 0.02, 0, 0.04, DARK);
  const s = h * 0.36;
  m.soft(at, -w / 2, w / 2, y, y + 0.055, 0.06, s, 0.01, tone(WHITE, 1.05));
  m.soft(at, -w / 2, w / 2, y, y + 0.055, s + 0.015, h, 0.01, tone(WHITE, 1.05));
  m.box(at, w / 2 - 0.11, w / 2 - 0.075, y - 0.035, y, s + 0.12, s + h * 0.28, METAL);
  m.box(at, w / 2 - 0.11, w / 2 - 0.075, y - 0.035, y, s - h * 0.16, s - 0.06, METAL);
}

/** 車。前が +x */
function car(m: Mesh, at: At, w: number, d: number, h: number): void {
  const c = rgb('#a3564a'),
    x = (v: number): number => v * w,
    y = d / 2,
    belt = h * 0.6;
  for (const s of [-1, 1])
    for (const u of [-0.3, 0.3]) {
      const a = at.move(x(u), s * (y - 0.06), h * 0.22).tipX(Math.PI / 2);
      m.post(a, 0, 0, h * 0.22, -0.1, 0.1, rgb('#25282c'), h * 0.22, 18);
      m.post(a, 0, 0, h * 0.12, -0.112, 0.112, METAL, h * 0.12, 12);
    }
  /* 車体の下半分・ボンネット・客室 */
  m.soft(at, x(-0.5), x(0.5), -y, y, h * 0.16, belt * 0.92, h * 0.09, c);
  const lo: [number, number] = [x(-0.42), x(0.22)],
    hi: [number, number] = [x(-0.32), x(0.07)],
    yi = y * 0.92,
    yt = y * 0.76,
    z0 = belt * 0.9,
    z1 = h * 0.97;
  const g = GLASS;
  m.quad(at, [lo[0], -yi, z0], [lo[1], -yi, z0], [hi[1], -yt, z1], [hi[0], -yt, z1], g);
  m.quad(at, [lo[1], yi, z0], [lo[0], yi, z0], [hi[0], yt, z1], [hi[1], yt, z1], g);
  m.quad(at, [lo[1], -yi, z0], [lo[1], yi, z0], [hi[1], yt, z1], [hi[1], -yt, z1], tone(g, 1.1));
  m.quad(at, [lo[0], yi, z0], [lo[0], -yi, z0], [hi[0], -yt, z1], [hi[0], yt, z1], g);
  m.box(at, hi[0], hi[1], -yt, yt, z1 - 0.02, h, c, tone(c, 1.08));
  for (const s of [-1, 1]) {
    m.box(at, x(-0.13), x(-0.1), s < 0 ? -yi - 0.005 : yt * 0.9, s < 0 ? -yt * 0.9 : yi + 0.005, z0, z1, c);
    m.ball(at, x(0.485), s * y * 0.68, h * 0.42, 0.06, 0.16, 0.08, rgb('#e6dfc4'), 0.2, 10, 6);
    m.ball(at, x(-0.49), s * y * 0.7, h * 0.42, 0.04, 0.14, 0.07, rgb('#8f2e28'), 0.1, 10, 6);
  }
}

export function addObstacle(m: Mesh, o: Obstacle, place: Place, seed: number): void {
  const f = facing(o, place),
    turned = f === 1 || f === 3,
    at = O.move(o.x, o.y).turn((f * Math.PI) / 2),
    w = turned ? o.d : o.w,
    d = turned ? o.w : o.d;
  if (o.name === '本棚') shelf(m, at, w, d, o.h, seed);
  else if (o.name === 'ソファ') sofa(m, at, w, d, o.h);
  else if (o.name === 'テーブル') table(m, at, w, d, o.h);
  else if (o.name === '冷蔵庫') fridge(m, at, w, d, o.h);
  else if (o.name === '車') {
    /* 長い辺が前後 */
    const long = o.w >= o.d;
    car(m, O.move(o.x, o.y).turn(long ? 0 : Math.PI / 2), long ? o.w : o.d, long ? o.d : o.w, o.h);
  } else {
    const wide = o.w >= o.d;
    screen(m, O.move(o.x, o.y).turn(wide ? 0 : Math.PI / 2), wide ? o.w : o.d, wide ? o.d : o.w, o.h);
  }
}

/* ---------- 木 ---------- */

/** 葉の茂った木。場所に置くときの大きさは、呼び出し側が px で決める */
export function addTree(m: Mesh, x: number, y: number, r: number, look: number, dark: number): void {
  const at = O.move(x, y).turn(look * 6.28),
    g: RGB[] = [rgb('#66854a'), rgb('#76934f'), rgb('#567a4b'), rgb('#869a55')],
    c = tone(g[Math.floor(look * 3.99)], dark);
  m.rod(at, [0, 0, 0], [0, 0, r * 1.15], r * 0.13, rgb('#6b4d36'), r * 0.09, 8);
  const lobes = 6;
  m.ball(at, 0, 0, r * 1.75, r * 0.66, r * 0.66, r * 0.62, tone(c, 1.12), 0, 9, 6);
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + look,
      q = r * (0.5 + 0.09 * ((i * 7) % 3));
    m.ball(
      at,
      r * 0.52 * Math.cos(a),
      r * 0.52 * Math.sin(a),
      r * (1.32 + 0.12 * (i % 2)),
      q,
      q,
      q * 0.88,
      tone(c, 0.9 + 0.07 * (i % 3)),
      0,
      9,
      6,
    );
  }
}
/** 下草の茂み */
export function addBush(m: Mesh, x: number, y: number, r: number, look: number): void {
  const at = O.move(x, y).turn(look * 6.28),
    c = tone(rgb('#64853f'), 0.86 + look * 0.3);
  for (const [a, b, q] of [
    [-0.45, 0, 0.62],
    [0.4, 0.15, 0.7],
    [0.05, -0.35, 0.55],
  ])
    m.ball(at, a * r, b * r, q * r * 0.55, q * r, q * r, q * r * 0.75, tone(c, 0.92 + 0.2 * (q - 0.55)), 0, 8, 5);
}

export interface Plant {
  x: number;
  y: number;
  r: number;
  look: number;
  bush: boolean;
}
/** 林の木と下草。前からある 16 本の位置に、縁の木と下草を足す（位置は幅・奥行きの半分に対する割合、大きさは TREES の半径と同じ単位） */
export const PLANTS: readonly Plant[] = (() => {
  const r = xorshift32(2611),
    out: Plant[] = TREES.map(([x, y, q], i) => ({ x, y, r: q, look: (i * 0.37) % 1, bush: false }));
  for (let i = 0; i < 1400 && out.length < 92; i++) {
    const x = (r() - 0.5) * 2.7,
      y = (r() - 0.5) * 3.1,
      bush = out.length > 62,
      q = bush ? 0.28 + r() * 0.2 : 0.62 + r() * 0.5,
      far = Math.max(Math.abs(x), Math.abs(y));
    /* 初めの 18 本は場所の中へ、その後は縁へ足す */
    if (!bush && (out.length < 34 ? far > 0.98 : far < 0.98)) continue;
    if (Math.hypot(x, y) < 0.26) continue;
    if (out.some((p) => Math.hypot((p.x - x) * 1.5, p.y - y) < (p.r + q) * (bush ? 0.13 : 0.115))) continue;
    out.push({ x, y, r: q, look: r(), bush });
  }
  return out;
})();

/* ---------- 路地 ---------- */

const PLASTER = ['#a89c86', '#8d7a63', '#98907f', '#7c6a58', '#a08f74', '#868a80'].map(rgb),
  NOREN = ['#3d5570', '#8a4238', '#55694a', '#6a5270'].map(rgb),
  TILE = ['#59616a', '#646a6c', '#5a5f58'].map(rgb),
  PANE = rgb('#f0c67c');

/** 瓦屋根。棟は通りと平行で、通りの側（−y）と奥へ下る */
function roof(m: Mesh, x0: number, x1: number, y0: number, y1: number, z: number, rise: number, c: RGB): void {
  const ym = (y0 + y1) / 2,
    step = 0.55,
    n = Math.max(1, Math.round((x1 - x0) / step));
  for (const [a, b] of [
    [y0, ym],
    [y1, ym],
  ]) {
    for (let i = 0; i < n; i++) {
      const u0 = x0 + ((x1 - x0) * i) / n,
        u1 = x0 + ((x1 - x0) * (i + 1)) / n,
        um = u0 + (u1 - u0) * 0.62,
        k = 0.95 + 0.05 * ((i * 5) % 3);
      /* 軒から棟へ、重ねた瓦の段 */
      const q = (xa: number, xb: number, dz: number, col: RGB): void => {
        const R = 7;
        for (let j = 0; j < R; j++) {
          const p = a + ((b - a) * j) / R,
            s = a + ((b - a) * (j + 1)) / R,
            zp = z + (rise * j) / R + dz + 0.05,
            zs = z + (rise * (j + 1)) / R + dz,
            cc = tone(col, 0.98 + 0.03 * ((i * 3 + j * 5) % 4));
          if (a < b) m.quad(O, [xa, p, zp], [xb, p, zp], [xb, s, zs], [xa, s, zs], cc);
          else m.quad(O, [xb, p, zp], [xa, p, zp], [xa, s, zs], [xb, s, zs], cc);
          if (a < b) m.quad(O, [xa, p, zp - 0.1], [xb, p, zp - 0.1], [xb, p, zp], [xa, p, zp], tone(cc, 0.6));
        }
      };
      q(u0, um, 0.07, tone(c, k * 1.06));
      q(um, u1, 0, tone(c, k * 0.72));
    }
  }
  m.box(O, x0 - 0.05, x1 + 0.05, ym - 0.16, ym + 0.16, z + rise, z + rise + 0.2, tone(c, 0.85));
  m.box(O, x0, x1, y0, y0 + 0.12, z - 0.14, z + 0.05, rgb('#5d4634'));
  /* 妻側の三角の壁 */
  for (const [x, s] of [
    [x0 + 0.1, -1],
    [x1 - 0.1, 1],
  ])
    if (s < 0) m.tri(O, [x, y1, z], [x, y0, z], [x, ym, z + rise], rgb('#7c6a58'));
    else m.tri(O, [x, y0, z], [x, y1, z], [x, ym, z + rise], rgb('#7c6a58'));
}

/** 床から 0.4 m で切った建物。通りの側（y1）に戸口を開け、中は無地にする */
function cutaway(m: Mesh, x0: number, x1: number, y0: number, y1: number, pick: number): void {
  const t = 0.24,
    H = 0.4,
    wall = rgb('#8a8272'),
    cut = rgb('#4a4844'),
    floor = rgb('#87806f'),
    door = x0 + (x1 - x0) * (pick < 0.5 ? 0.16 : 0.58),
    bar = (a: number, b: number, c: number, d: number): void => m.box(O, a, b, c, d, 0, H, wall, cut);
  m.quad(O, [x0, y0, 0.06], [x1, y0, 0.06], [x1, y1, 0.06], [x0, y1, 0.06], floor);
  bar(x0, door, y1 - t, y1);
  bar(door + 1.15, x1, y1 - t, y1);
  bar(x0, x0 + t / 2, y0, y1);
  bar(x1 - t / 2, x1, y0, y1);
  bar(x0, x1, y0, y0 + t);
  /* 間仕切り */
  const cx = x0 + (x1 - x0) * (pick < 0.5 ? 0.6 : 0.42);
  bar(cx, cx + t / 2, y0, y0 + (y1 - y0) * 0.55);
  bar(cx + t / 2, x1, y0 + (y1 - y0) * 0.55 - t / 2, y0 + (y1 - y0) * 0.55);
}

/** 通りの両側の建物。奥の側は正面を見せ、手前の側は低く切って通りを見せる */
export function addAlley(m: Mesh, place: Place, lit: number, reach: number): void {
  const hw = place.w / 2 + Math.max(10, place.w * 0.3),
    hd = place.d / 2,
    DEEP = 7.2,
    LANE = 1;
  for (const side of [1, -1] as const)
    for (let row = 0; row < 6 && hd + row * (DEEP + LANE) < reach; row++) {
      const r = xorshift32((side > 0 ? 71 : 203) + row * 37),
        near = hd + row * (DEEP + LANE);
      let x = -hw - r() * 3;
      for (let i = 0; x < hw && i < 70; i++) {
        const w = 4.4 + r() * 3,
          x0 = x + 0.05,
          x1 = x + w - 0.05,
          wall = PLASTER[Math.floor(r() * PLASTER.length)],
          h = 2.9 + r() * 2.1,
          deep = DEEP - r() * 0.8,
          pick = r(),
          c = TILE[Math.floor(r() * TILE.length)],
          on = r() < 0.6;
        x += w;
        if (side < 0) {
          cutaway(m, x0, x1, -near - deep, -near, pick);
          continue;
        }
        m.box(O, x0, x1, near, near + deep, 0, h, wall);
        roof(m, x0 - 0.03, x1 + 0.03, near + 0.05, near + deep + 0.3, h, 1.6, c);
        if (row === 0) front(m, x0, x1, hd, h, pick, on, lit, c, r);
      }
    }
}

/** 奥の側の建物の正面（通りの側は −y） */
function front(
  m: Mesh,
  x0: number,
  x1: number,
  y: number,
  h: number,
  pick: number,
  on: boolean,
  lit: number,
  tile: RGB,
  r: () => number,
): void {
  const w = x1 - x0,
    base = rgb('#5e4a38'),
    door = x0 + (pick < 0.5 ? w * 0.18 : w * 0.56),
    dw = 1.15,
    pane = on ? PANE : rgb('#6f7f84'),
    glow = on ? lit : 0,
    face = (a: number, b: number, z0: number, z1: number, dy: number, col: RGB, e = 0): void => {
      m.quad(O, [a, y - dy, z0], [b, y - dy, z0], [b, y - dy, z1], [a, y - dy, z1], col, e);
    };
  face(x0, x1, 0, 0.7, 0.02, base);
  /* 格子の引き戸 */
  m.box(O, door - 0.07, door + dw + 0.07, y - 0.08, y, 0, 2.06, base);
  face(door, door + dw, 0.12, 1.96, 0.09, pane, glow);
  for (let k = 0; k <= 4; k++)
    m.box(O, door + (dw * k) / 4 - 0.025, door + (dw * k) / 4 + 0.025, y - 0.12, y - 0.08, 0.05, 2, base);
  m.box(O, door, door + dw, y - 0.12, y - 0.08, 0.75, 0.83, base);
  /* 窓 */
  const wx = door > (x0 + x1) / 2 - 0.6 ? x0 + 0.45 : door + dw + 0.45,
    ww = Math.max(0.6, Math.min(1.7, (door > wx ? door - 0.35 : x1 - 0.35) - wx));
  m.box(O, wx - 0.07, wx + ww + 0.07, y - 0.07, y, 0.98, 1.97, base);
  face(wx, wx + ww, 1.05, 1.9, 0.08, pane, glow);
  for (let k = 1; k < 5; k++)
    m.box(O, wx + (ww * k) / 5 - 0.02, wx + (ww * k) / 5 + 0.02, y - 0.1, y - 0.07, 1.05, 1.9, base);
  /* 2 階の窓 */
  if (h > 3.9) {
    const q = r() < 0.4,
      c = (x0 + x1) / 2;
    m.box(O, c - 0.85, c + 0.85, y - 0.06, y, h - 1.12, h - 0.32, base);
    face(c - 0.78, c + 0.78, h - 1.05, h - 0.39, 0.07, q ? PANE : rgb('#64747a'), q ? lit : 0);
    m.box(O, c - 0.03, c + 0.03, y - 0.09, y - 0.06, h - 1.05, h - 0.39, base);
  }
  /* のれん・ひさし・植木鉢 */
  if (pick < 0.6) {
    const n = NOREN[Math.floor(r() * NOREN.length)];
    for (let k = 0; k < 4; k++) face(door - 0.1 + k * 0.34, door - 0.1 + k * 0.34 + 0.31, 1.4, 2.12, 0.42, n);
    m.rod(O, [door - 0.2, y - 0.42, 2.13], [door + 1.35, y - 0.42, 2.13], 0.025, WOOD2, 0.025, 6);
  }
  m.quad(
    O,
    [x0 + 0.1, y - 0.55, 2.3],
    [x1 - 0.1, y - 0.55, 2.3],
    [x1 - 0.1, y, 2.62],
    [x0 + 0.1, y, 2.62],
    tone(tile, 0.92),
  );
  m.box(O, x0 + 0.1, x1 - 0.1, y - 0.57, y - 0.51, 2.24, 2.33, base);
  if (r() < 0.55) {
    const px = wx + ww * 0.5;
    for (const dx of [-0.35, 0.1]) {
      m.post(O, px + dx, y - 0.32, 0.13, 0, 0.26, rgb('#8d5a42'), 0.17, 10);
      m.ball(O, px + dx, y - 0.32, 0.42, 0.22, 0.2, 0.2, rgb('#64853f'), 0, 8, 5);
    }
  }
}

/* ---------- 部屋・ホール ---------- */

/** 図に描く壁の高さ。高い天井は途中で切る */
export const wallH = (h: number, d: number): number => Math.min(h, Math.max(2.4, d * 0.24));

/** 壁。手前は低く切り、中を見せる */
export function addRoom(m: Mesh, place: Place, h: number, lit: number): void {
  const hw = place.w / 2,
    hd = place.d / 2,
    hall = place.id === 'hall',
    t = Math.max(0.1, Math.min(place.w, place.d) * 0.022),
    H = wallH(h, place.d),
    low = Math.min(0.16, H),
    wall = hall ? rgb('#a69c8a') : rgb('#b9b19d'),
    cut = rgb('#5b5a54'),
    base = hall ? rgb('#7d705c') : rgb('#8a6b4c');
  m.box(O, -hw - t, hw + t, hd, hd + t, 0, H, wall, cut);
  m.box(O, -hw - t, -hw, -hd, hd, 0, H, wall, cut);
  m.box(O, hw, hw + t, -hd, hd, 0, H, wall, cut);
  m.box(O, -hw - t, hw + t, -hd - t, -hd, 0, low, wall, cut);
  /* 幅木 */
  const b = hall ? 0.35 : 0.1,
    e = 0.015;
  m.box(O, -hw, hw, hd - e, hd, 0, b, base);
  m.box(O, -hw, -hw + e, -hd, hd, 0, b, base);
  m.box(O, hw - e, hw, -hd, hd, 0, b, base);
  const glass = lit > 0.5 ? rgb('#3c4c63') : rgb('#a9c3cc'),
    /* 窓。中心 x と幅 */
    win = (x: number, w: number, z0: number, z1: number): void => {
      m.box(O, x - w / 2 - 0.07, x + w / 2 + 0.07, hd - 0.05, hd, z0 - 0.07, z1 + 0.07, base);
      m.quad(
        O,
        [x - w / 2, hd - 0.06, z0],
        [x + w / 2, hd - 0.06, z0],
        [x + w / 2, hd - 0.06, z1],
        [x - w / 2, hd - 0.06, z1],
        glass,
        0.35,
      );
      m.box(O, x - 0.025, x + 0.025, hd - 0.09, hd - 0.05, z0, z1, base);
      m.box(O, x - w / 2, x + w / 2, hd - 0.09, hd - 0.05, (z0 + z1) / 2 - 0.02, (z0 + z1) / 2 + 0.02, base);
    };
  if (hall) {
    const n = Math.max(2, Math.round(place.w / 5));
    for (let i = 0; i <= n; i++) {
      const x = -hw + 0.45 + ((place.w - 0.9) * i) / n;
      m.box(O, x - 0.45, x + 0.45, hd - 0.35, hd, 0, H, tone(wall, 1.06), cut);
      if (i < n) win(x + (place.w - 0.9) / n / 2, Math.min(1.7, place.w / n - 1.6), H * 0.3, H * 0.84);
    }
    const q = Math.max(2, Math.round(place.d / 5));
    for (const s of [-1, 1])
      for (let i = 0; i < q; i++) {
        const y = -hd + (place.d * (i + 0.5)) / q;
        m.box(O, s < 0 ? -hw : hw - 0.35, s < 0 ? -hw + 0.35 : hw, y - 0.45, y + 0.45, 0, H, tone(wall, 1.06), cut);
      }
    return;
  }
  const w = Math.min(1.7, place.w * 0.24),
    z1 = Math.min(H - 0.3, 2.05);
  if (z1 > 1.2) {
    win(place.w * 0.06, w, 0.95, z1);
    for (const s of [-1, 1])
      for (let k = 0; k < 3; k++) {
        const x = place.w * 0.06 + s * (w / 2 + 0.05 + k * 0.09);
        m.post(O, x, hd - 0.1, 0.05, 0.5, z1 + 0.14, tone(rgb('#9c8a6e'), 0.94 + 0.08 * (k % 2)), 0.05, 8);
      }
    m.rod(
      O,
      [place.w * 0.06 - w / 2 - 0.42, hd - 0.1, z1 + 0.16],
      [place.w * 0.06 + w / 2 + 0.42, hd - 0.1, z1 + 0.16],
      0.022,
      DARK,
      0.022,
      6,
    );
  }
}
