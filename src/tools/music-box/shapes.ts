/** オルゴールの機械の寸法 [mm]・部品の形・部品ごとの動き。x は円筒の軸、y は上、z は手前 */
import { noteHz } from '@lib/music/note';
import type { Mat, Part } from './metal-gl';
import { alongX, alongY, dirOf, gearOutline, ident, move, type P3, Solid, spinX, spinY, wheel } from './solid';
import { type Tooth, toothFor } from './tooth';
import { COUNT, type Work } from './work';

const TAU = Math.PI * 2;
export const PITCH = 1.12;
/** 円筒: 中心の高さ・奥行き、半径、ピンの先までの半径、左端 */
export const CYL = { y: 12, z: -2, r: 6.6, tip: 7.35, x0: -1.4, len: COUNT * PITCH + 1.4 };
export const toothX = (k: number): number => CYL.x0 + 0.7 + (k + 0.5) * PITCH;
/** ピンが歯を離すときの、歯の持ち上がり [mm] と円筒の角度 */
export const LIFT = 0.62;
export const REL = Math.asin(LIFT / CYL.tip);
/** 歯の先の位置 */
export const TIPZ = CYL.z + CYL.tip * Math.cos(REL) - 0.02;
/** 歯の台の手前の端と、土台の手前の端。最も長い歯（約 20 mm）の奥に、ねじ 2 本の幅を取る */
const COMB_Z = 32.4,
  BASE_Z = 34.6,
  SCREW_Z = 29.2;
/** 鉛の密度 [kg/m³] */
const LEAD_RHO = 11340;
/** 歯の寸法のキャッシュ。図を描くたびに求め直さない。厚みが変わったら捨てる */
const sizes = { thick: 0, by: new Map<number, Tooth>() };
function sizeOf(n: number, thick: number): Tooth {
  if (sizes.thick !== thick) {
    sizes.thick = thick;
    sizes.by.clear();
  }
  let t = sizes.by.get(n);
  if (!t) {
    t = toothFor(noteHz(n), thick);
    sizes.by.set(n, t);
  }
  return t;
}
/** 音の高さ n、厚み thick [mm] の歯の長さ [mm] */
export const lenOf = (n: number, thick: number): number => sizeOf(n, thick).L * 1000;
/* 歯数。ぜんまいの筒から円筒へは 33:12、円筒から羽根へは 46:8・38:6・24 で、18 本の歯の機械に合わせた（SOURCES.md） */
const Z = { bar: 66, pin: 24, drum: 46, p1: 8, w1: 38, p2: 6, worm: 24 };
/** 歯車の大きさの単位（モジュール）と、歯数 z の歯車の半径 [mm] */
const MOD = 0.3,
  rg = (z: number): number => (z * MOD) / 2;
/** ぜんまいの筒: 中心・半径・左右の端。奥行きは、歯車の噛み合いから決まる */
const BAR = {
  y: 13.9,
  z: CYL.z - Math.sqrt((rg(Z.bar) + rg(Z.pin)) ** 2 - (13.9 - CYL.y) ** 2),
  r: 9.6,
  x0: -29,
  x1: -9.4,
};
/** 増速の軸 2 本の奥行き。高さは円筒と同じ */
const Z1 = CYL.z + rg(Z.drum) + rg(Z.p1),
  Z2 = Z1 + rg(Z.w1) + rg(Z.p2);
/** 増速の歯車の左右の位置 */
const X1 = -5.2,
  X2 = -10.6;
/** 羽根の縦の軸 */
export const FAN = { x: -15.2, z: Z2 + rg(Z.worm) + 1.05 };
/** 円筒 1 周で羽根が回る数 */
export const FAN_RATIO = Math.round((Z.drum / Z.p1) * (Z.w1 / Z.p2) * Z.worm);
/** ぜんまいの筒 1 周で円筒が回る数 */
export const BAR_RATIO = Z.bar / Z.pin;
/** 筒の歯車の歯が、円筒の小歯車の谷に入る角度 */
const BAR_PH = ((Z.bar + Z.pin) * Math.atan2(CYL.y - BAR.y, CYL.z - BAR.z) - Math.PI) / Z.bar;

const BRASS: Mat = { c: [0.86, 0.62, 0.27], metal: 1, rough: 0.3 },
  PLATE: Mat = { c: [0.86, 0.66, 0.36], metal: 1, rough: 0.46, kind: 3 },
  DRUM: Mat = { c: [0.88, 0.65, 0.3], metal: 1, rough: 0.24, kind: 2 },
  GEAR: Mat = { c: [0.88, 0.67, 0.34], metal: 1, rough: 0.33 },
  STEEL: Mat = { c: [0.62, 0.64, 0.68], metal: 1, rough: 0.27 },
  PIN: Mat = { c: [0.8, 0.81, 0.84], metal: 1, rough: 0.3 },
  COMB: Mat = { c: [0.8, 0.82, 0.86], metal: 1, rough: 0.34 },
  LEAD: Mat = { c: [0.34, 0.35, 0.37], metal: 1, rough: 0.62 },
  DARK: Mat = { c: [0.2, 0.2, 0.22], metal: 1, rough: 0.4 },
  WOOD: Mat = { c: [0.17, 0.075, 0.034], metal: 0, rough: 0.42, kind: 1 },
  FANM: Mat = { c: [0.86, 0.88, 0.9], metal: 1, rough: 0.38 };

const X = alongX(),
  Y = alongY();
const cyl = (s: Solid, r: number, a: number, b: number, at = X, n = 40, ch = 0.18): Solid =>
  s.lathe(
    [
      [a, 0],
      [a, r - ch],
      [a + ch, r],
      [b - ch, r],
      [b, r - ch],
      [b, 0],
    ],
    n,
    at,
    dirOf(at),
  );

export interface Pose {
  /** 円筒の回った数 */
  u: number;
  /** ぜんまいを巻いた分だけ、かぎが回った数 */
  key: number;
  /** 羽根の回った数 */
  fan: number;
  /** 羽根が速くて残像だけになるか */
  blur: boolean;
}
/** 動かない部品と歯車の形。1 度だけ作る */
export function fixedShapes(put: (id: string, s: Solid) => void): void {
  const wood = new Solid();
  wood.quad([-260, 0, 260], [260, 0, 260], [260, 0, -260], [-260, 0, -260]);
  put('wood', wood);
  const base = new Solid();
  const r = 3,
    [x0, x1, z0, z1] = [-32, 27.5, -27, BASE_Z],
    ps: [number, number][] = [];
  for (const [cx, cz, a0] of [
    [x1 - r, z0 + r, 0],
    [x0 + r, z0 + r, 1],
    [x0 + r, z1 - r, 2],
    [x1 - r, z1 - r, 3],
  ])
    for (let i = 0; i <= 6; i++) {
      const a = ((a0 + i / 6) * Math.PI) / 2;
      ps.push([cx + r * Math.cos(a), -cz + r * Math.sin(a)]);
    }
  base.slab(ps, 0.4, 2.6, Y);
  put('base', base);
  /* 軸受け。円筒の左右と、香箱の左右 */
  const br = new Solid(),
    stand = (x: number, w: number, y: number, z: number, half: number, foot: number): void => {
      const o: [number, number][] = [
        [-foot, 2.6],
        [foot, 2.6],
      ];
      for (let i = 0; i <= 14; i++) {
        const a = -0.25 + (i / 14) * (Math.PI + 0.5);
        o.push([half * Math.cos(a), y + half * Math.sin(a)]);
      }
      br.slab(o, x, x + w, (u, v, k) => [k, v, z - u], [0, y * 0.6]);
    };
  stand(CYL.x0 + CYL.len + 0.5, 1.3, CYL.y, CYL.z, 2.7, 4.4);
  stand(-9.1, 0.9, CYL.y, CYL.z, 2.4, 3.4);
  stand(BAR.x0 - 1.7, 1.3, BAR.y, BAR.z, 3.2, 5.4);
  stand(BAR.x1 + 0.4, 1, BAR.y, BAR.z, 3, 4.6);
  put('stand', br);
  /* 羽根と増速の軸の軸受け */
  const gb = new Solid(),
    post = (x: number, z: number): Solid => gb.box(x, x + 0.8, 2.6, 13.2, z - 1.1, z + 1.1);
  post(-3.1, Z1);
  post(-12.8, Z1);
  post(-8.7, Z2);
  gb.box(-19.4, -18.4, 2.6, 17.1, Z2 - 1.8, FAN.z + 1.2);
  gb.box(-19.4, FAN.x + 1.3, 16.2, 17.1, FAN.z - 1.2, FAN.z + 1.2);
  gb.box(FAN.x - 1.6, FAN.x + 1.6, 2.6, 3.6, FAN.z - 1.6, FAN.z + 1.6);
  put('govb', gb);
  const bar = new Solid();
  cyl(bar, BAR.r, BAR.x0, BAR.x1 - 2.2, X, 72, 0.5);
  for (const x of [BAR.x0 + 0.9, BAR.x1 - 3.2]) cyl(bar, BAR.r + 0.35, x - 0.35, x + 0.35, X, 72, 0.12);
  /* 香箱と歯車をつなぐ軸 */
  cyl(bar, 2.1, BAR.x1 - 2.6, -6.2, X, 32, 0.15);
  put('bar', bar);
  const bg = new Solid();
  bg.slab(gearOutline(rg(Z.bar), Z.bar, 0.62), -0.7, 0.7, X, [0, 0]);
  put('bgear', bg);
  const pn = new Solid();
  pn.slab(gearOutline(rg(Z.pin), Z.pin, 0.62), -1.1, 1.1, X, [0, 0]);
  put('pinion', pn);
  const w0 = new Solid();
  wheel(w0, rg(Z.drum), Z.drum, 0.6, -0.55, 0.55, 5, X);
  put('w0', w0);
  /* 増速の軸。小歯車と軸は鋼、大きい歯車は真鍮にする */
  const s1 = new Solid();
  s1.slab(gearOutline(rg(Z.p1), Z.p1, 0.62), -1, 1, X, [0, 0]);
  cyl(s1, 0.45, -12.7 - X1, -2.4 - X1, X, 16, 0.05);
  put('s1', s1);
  const w1 = new Solid();
  wheel(w1, rg(Z.w1), Z.w1, 0.6, -0.5, 0.5, 4, X);
  put('w1', w1);
  const s2 = new Solid();
  s2.slab(gearOutline(rg(Z.p2), Z.p2, 0.62), -1, 1, X, [0, 0]);
  cyl(s2, 0.42, -19 - X2, -8 - X2, X, 16, 0.05);
  put('s2', s2);
  const w2 = new Solid();
  wheel(w2, rg(Z.worm), Z.worm, 0.55, -0.55, 0.55, 0, X);
  put('w2', w2);
  const sh = new Solid();
  cyl(sh, 1.0, -9.6, CYL.x0 + CYL.len + 2.2, X, 24, 0.1);
  put('shaft', sh);
  const dr = new Solid();
  cyl(dr, CYL.r, CYL.x0, CYL.x0 + CYL.len, X, 96, 0.22);
  put('drum', dr);
  /* 羽根。軸に巻いたウォームと、2 枚の板 */
  const fan = new Solid();
  cyl(fan, 0.42, 3.4, 22.4, Y, 14, 0.05);
  const yc = CYL.y;
  for (let i = 0; i < 96; i++) {
    const t = (i / 16) * TAU,
      t2 = ((i + 1) / 16) * TAU,
      y = yc - 2.8 + (i / 16) * 0.94,
      y2 = yc - 2.8 + ((i + 1) / 16) * 0.94,
      p = (a: number, rr: number, yy: number): P3 => [rr * Math.cos(a), yy, -rr * Math.sin(a)];
    fan.quad(p(t, 0.4, y - 0.32), p(t2, 0.4, y2 - 0.32), p(t2, 1.05, y2), p(t, 1.05, y));
    fan.quad(p(t, 1.05, y), p(t2, 1.05, y2), p(t2, 0.4, y2 + 0.32), p(t, 0.4, y + 0.32));
  }
  put('worm', fan);
  const bl = new Solid();
  cyl(bl, 0.95, 18.6, 21.8, Y, 20, 0.1);
  for (const s of [1, -1]) bl.box(s > 0 ? 0.7 : -5.6, s > 0 ? 5.6 : -0.7, 18.1, 22.3, -0.17, 0.17);
  put('blade', bl);
  /* 巻きかぎ */
  const key = new Solid();
  cyl(key, 0.95, BAR.x0 - 9, BAR.x0, X, 20, 0.1);
  for (const s of [1, -1]) {
    const o: [number, number][] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      o.push([3.5 * Math.cos(a), s * 3.7 + 2.7 * Math.sin(a)]);
    }
    key.slab(o, BAR.x0 - 9.5, BAR.x0 - 8.3, X, [0, s * 3.7]);
  }
  key.box(BAR.x0 - 9.3, BAR.x0 - 8.5, -1.7, 1.7, -0.9, 0.9);
  put('key', key);
  const scr = new Solid();
  scr.lathe(
    [
      [0, 0],
      [0, 2.15],
      [0.8, 2.15],
      [1.25, 1.7],
      [1.25, 0],
    ],
    32,
    Y,
    dirOf(Y),
  );
  put('screw', scr);
  const slot = new Solid();
  slot.box(-1.75, 1.75, 1.1, 1.28, -0.24, 0.24);
  put('slot', slot);
}
/** おもりの高さの上限 [mm]。土台に当たらない高さ */
const LEAD_MAX = 7;
/** 歯のおもりの質量と幅 [mm] から、鉛のおもりの大きさ [mm] を決める */
function leadSize(m: number, wide: number): { long: number; high: number } | null {
  const v = (m * 1e9) / LEAD_RHO;
  if (v < 0.02) return null;
  const long = Math.max(0.8, Math.min(3.4, Math.sqrt((v / wide) * 2.6)), v / (wide * LEAD_MAX));
  return { long, high: v / (wide * long) };
}
/** 歯と台。歯の音か厚み thick [mm] を替えるたびに作り直す */
export function combShapes(d: Work, thick: number, put: (id: string, s: Solid) => void): void {
  const top = CYL.y + 0.2,
    w = 0.41,
    N = 14,
    comb = new Solid();
  d.teeth.forEach((n, k) => {
    const x = toothX(k),
      L = lenOf(n, thick),
      s = new Solid();
    for (let i = 0; i < N; i++) {
      const za = TIPZ + (L * i) / N,
        zc = TIPZ + (L * (i + 1)) / N,
        /* 先だけ細くする */
        a = w * (i ? 1 : 0.62),
        lo = top - thick;
      s.quad([x - w, top, zc], [x + w, top, zc], [x + a, top, za], [x - a, top, za]);
      s.quad([x - a, lo, za], [x + a, lo, za], [x + w, lo, zc], [x - w, lo, zc]);
      s.quad([x + w, lo, zc], [x + a, lo, za], [x + a, top, za], [x + w, top, zc]);
      s.quad([x - a, lo, za], [x - w, lo, zc], [x - w, top, zc], [x - a, top, za]);
      if (!i) s.quad([x + a, lo, za], [x - a, lo, za], [x - a, top, za], [x + a, top, za]);
    }
    put(`t${k}`, s);
    const lead = new Solid(),
      m = leadSize(sizeOf(n, thick).m, 0.76);
    if (m) lead.box(x - 0.38, x + 0.38, top - thick - m.high, top - thick, TIPZ + 0.6, TIPZ + 0.6 + m.long);
    put(`l${k}`, lead);
    comb.box(x - PITCH / 2, x + PITCH / 2, top - 1.5, top + 0.15, TIPZ + L, COMB_Z);
  });
  const xa = toothX(0) - PITCH / 2,
    xb = toothX(COUNT - 1) + PITCH / 2,
    [low, high] = [d.teeth[0], d.teeth[COUNT - 1]].map((n) => TIPZ + lenOf(n, thick));
  comb.box(xa - 1.2, xa, top - 1.5, top + 0.15, low, COMB_Z);
  comb.box(xb, xb + 0.9, top - 1.5, top + 0.15, high, COMB_Z);
  put('comb', comb);
  const block = new Solid();
  block.box(xa - 1.2, xb + 0.9, 2.6, top - 1.5, Math.max(low, high) + 0.4, COMB_Z + 0.6);
  put('block', block);
}
/** 円筒のピン。打つ・抜くたびに作り直す */
export function pinShapes(d: Work, put: (id: string, s: Solid) => void): void {
  const pins = new Solid();
  for (const { k, u } of d.pins) {
    const a = REL - TAU * u,
      c = Math.cos(a),
      sn = Math.sin(a),
      x = toothX(k),
      r0 = 0.24,
      n = 7,
      /* 軸 dir = (0, sn, c)、横 e1 = x、e2 = (0, c, −sn) */
      P = (t: number, r: number, h: number): P3 => {
        const p = r * Math.cos(t),
          q = r * Math.sin(t);
        return [x + p, h * sn + q * c, h * c - q * sn];
      };
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * TAU,
        t1 = ((i + 1) / n) * TAU,
        n0: P3 = [Math.cos(t0), Math.sin(t0) * c, -Math.sin(t0) * sn],
        n1: P3 = [Math.cos(t1), Math.sin(t1) * c, -Math.sin(t1) * sn];
      pins.tri(P(t1, r0, CYL.r - 0.1), P(t0, r0, CYL.r - 0.1), P(t0, r0, CYL.tip), n1, n0, n0);
      pins.tri(P(t1, r0, CYL.r - 0.1), P(t0, r0, CYL.tip), P(t1, r0, CYL.tip), n1, n0, n1);
      pins.tri(P(0, 0, CYL.tip), P(t1, r0, CYL.tip), P(t0, r0, CYL.tip), [0, sn, c]);
    }
  }
  put('pins', pins);
}

export interface ToothState {
  /** 先の振れ [mm] と、鳴っている強さ 0〜1 */
  y: number;
  lit: number;
}
export function parts(p: Pose, d: Work, thick: number, ts: readonly ToothState[], held: number): Part[] {
  const a = TAU * p.u,
    I = ident(),
    c = spinX(a, 0, CYL.y, CYL.z),
    ba = -a / BAR_RATIO,
    a1 = (-a * Z.drum) / Z.p1,
    a2 = (-a1 * Z.w1) / Z.p2,
    out: Part[] = [
      { mesh: 'wood', mat: WOOD, at: I },
      { mesh: 'base', mat: PLATE, at: I },
      { mesh: 'stand', mat: PLATE, at: I },
      { mesh: 'govb', mat: PLATE, at: I },
      { mesh: 'bar', mat: BRASS, at: spinX(ba, 0, BAR.y, BAR.z) },
      { mesh: 'bgear', mat: GEAR, at: spinX(ba + BAR_PH, -7.6, BAR.y, BAR.z) },
      { mesh: 'pinion', mat: STEEL, at: spinX(a, -7.6, CYL.y, CYL.z) },
      { mesh: 'w0', mat: GEAR, at: spinX(a, X1, CYL.y, CYL.z) },
      { mesh: 's1', mat: STEEL, at: spinX(a1, X1, CYL.y, Z1) },
      { mesh: 'w1', mat: GEAR, at: spinX(a1, X2, CYL.y, Z1) },
      { mesh: 's2', mat: STEEL, at: spinX(a2, X2, CYL.y, Z2) },
      { mesh: 'w2', mat: GEAR, at: spinX(a2, FAN.x, CYL.y, Z2) },
      { mesh: 'shaft', mat: STEEL, at: c },
      { mesh: 'drum', mat: DRUM, at: c },
      { mesh: 'pins', mat: PIN, at: c },
      { mesh: 'worm', mat: STEEL, at: spinY(TAU * p.fan, FAN.x, 0, FAN.z) },
      { mesh: 'key', mat: STEEL, at: spinX(-TAU * p.key, 0, BAR.y, BAR.z) },
      { mesh: 'comb', mat: COMB, at: I },
      { mesh: 'block', mat: PLATE, at: I },
    ];
  /* 速く回る羽根は、残像だけを scene.ts が描く */
  if (!p.blur) out.push({ mesh: 'blade', mat: FANM, at: spinY(TAU * p.fan, FAN.x, 0, FAN.z) });
  for (const x of [toothX(4), toothX(COUNT - 6)]) {
    out.push({ mesh: 'screw', mat: STEEL, at: move(x, CYL.y + 0.35, SCREW_Z) });
    out.push({ mesh: 'slot', mat: DARK, at: spinY(x * 0.3, x, CYL.y + 0.35, SCREW_Z) });
  }
  d.teeth.forEach((n, k) => {
    const L = lenOf(n, thick),
      bend: P3 = [TIPZ + L, L, ts[k].y],
      g = ts[k].lit * 0.55 + (held === k ? 0.16 : 0);
    out.push({ mesh: `t${k}`, mat: g > 0.01 ? { ...COMB, c: [1, 0.74, 0.22], glow: g * 1.5 } : COMB, at: I, bend });
    out.push({ mesh: `l${k}`, mat: LEAD, at: I, bend });
  });
  return out;
}
