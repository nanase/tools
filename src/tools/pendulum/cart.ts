/**
 * 斜めから見た立体の台車の絵（SVG の文字列）。x は台車の中央の位置、k は部品の大きさの倍率。
 * 手前の板に歯車、天板の下にモータ、奥に丸い軸の軸受け、天板の上におもりと角度のエンコーダ
 */
import { f1, type P2, poly, type V3, type View } from '@lib/gfx/view3d';

/** 台車の幅、台車と端のブロックの間のゴムの厚さ、端のブロックの幅（k = 1 のとき [m]） */
export const CW = 0.19;
export const GAP = 0.016;
export const END = 0.03;

/** 台車の部品の奥行き（k = 1 のとき [m]。0 が振子の動く面） */
export const ZF = -0.05;
export const ZS = -0.2;
export const RACK_Y = -0.078;
export const SHAFT_Y = -0.036;
export const DESK_Y = -0.103;
/** 奥の端子の板の上の端 */
export const PLUG_Y = 0.066;
/** ラックの奥行き */
export const ZR0 = ZF + 0.002;
export const ZR1 = ZF + 0.017;
const PITCH = 0.0115;
const radius = (n: number) => (n * PITCH) / (2 * Math.PI);

function gear(v: View, cls: string, n: number, x: number, k: number, gx: number): string {
  const r = radius(n) * k,
    cx = x + gx * k,
    cy = RACK_Y * k + r,
    a0 = -Math.PI / 2 - cx / r,
    z0 = (ZF + 0.004) * k,
    z1 = (ZF + 0.014) * k;
  const ring = (z: number): P2[] => {
    const ps: P2[] = [];
    for (let i = 0; i < n; i++)
      for (const [d, q] of [
        [0.17, -0.38],
        [0.34, 0.3],
        [0.66, 0.3],
        [0.83, -0.38],
      ]) {
        const a = a0 + ((i + d) * 2 * Math.PI) / n,
          rr = r + q * PITCH * k;
        ps.push(v.pt([cx + rr * Math.cos(a), cy + rr * Math.sin(a), z]));
      }
    return ps;
  };
  let s = poly(`${cls}-r`, ring(z0)) + poly(`${cls}-f`, ring(z1));
  if (n > 14)
    for (let i = 0; i < 5; i++) {
      const a = a0 + (i * 2 * Math.PI) / 5,
        c: V3 = [cx + 0.55 * r * Math.cos(a), cy + 0.55 * r * Math.sin(a), z1];
      s += poly(
        'pf-hole',
        Array.from({ length: 10 }, (_, j) =>
          v.pt([c[0] + 0.17 * r * Math.cos((j * Math.PI) / 5), c[1] + 0.17 * r * Math.sin((j * Math.PI) / 5), z1]),
        ),
      );
    }
  return s + v.disc('pf-steel', cx, cy, z1, z1 + 0.006 * k, (n > 14 ? 0.25 : 0.4) * r, 14);
}

/** ラックより奥にある所 */
export function cartBack(v: View, x: number, k: number, load: number): string {
  const h = (CW / 2) * k,
    p = h - 0.012 * k,
    b = (m: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
      v.box(m, x + x0 * k, y0 * k, z0 * k, x + x1 * k, y1 * k, z1 * k);
  /* 奥の軸受け → モータ → 天板 → 手前の板 */
  let s = v.box('pf-dark', x - h, (SHAFT_Y - 0.02) * k, (ZS - 0.02) * k, x + h, (SHAFT_Y + 0.036) * k, (ZS + 0.02) * k);
  s += v.tube('pf-steel', [x + 0.05 * k, -0.034 * k, ZS * k], [x + 0.05 * k, -0.034 * k, ZF * k], 0.02 * k);
  s += v.box('pf-body', x - p, 0, (ZS - 0.02) * k, x + p, 0.014 * k, ZF * k);
  /* 端子の板。線は裏から出る */
  s += b('pf-dark', -0.046, 0.014, ZS - 0.02, 0.046, PLUG_Y, ZS - 0.01);
  if (load) s += b('pf-load', -0.066, 0.014, -0.18, 0.066, 0.014 + load, -0.085);
  s += v.box('pf-body', x - h, -0.07 * k, (ZF - 0.008) * k, x + h, 0.03 * k, ZF * k);
  return s;
}

/** ラックより手前にある所（歯車と振子の軸） */
export function cartFront(v: View, x: number, k: number): string {
  return (
    gear(v, 'pf-white', 18, x, k, -0.045) +
    gear(v, 'pf-brass', 9, x, k, 0.052) +
    v.disc('pf-dark', x, 0, ZF * k, (ZF + 0.008) * k, 0.021 * k, 22) +
    v.tube('pf-steel', [x, 0, (ZF + 0.008) * k], [x, 0, -0.008 * k], 0.006 * k)
  );
}

/** ラックの奥の面・歯の間の谷・歯の上の面。歯車より先に描く */
export function rackBack(v: View, re: number, k: number): string {
  const p = PITCH * k,
    y = RACK_Y * k,
    lo = y - 0.36 * p,
    hi = y + 0.3 * p,
    m = Math.floor(re / p - 0.5);
  let s = v.quad('pf-steel-r', [-re, lo, ZR0 * k], [re, lo, ZR0 * k], [re, lo, ZR1 * k], [-re, lo, ZR1 * k]);
  let d = '';
  for (let i = -m; i <= m; i++) {
    const q = [
      [(i - 0.17) * p, ZR0 * k],
      [(i + 0.17) * p, ZR0 * k],
      [(i + 0.17) * p, ZR1 * k],
      [(i - 0.17) * p, ZR1 * k],
    ].map(([x, z]) => v.pt([x, hi, z]));
    d += `M${q.map((c) => `${f1(c[0])} ${f1(c[1])}`).join('L')}Z`;
  }
  s += `<path class="pf-steel-t" d="${d}"/>`;
  return s;
}
/** ラックの手前の面（山形の歯）。歯車の下の歯を隠す */
export function rackFront(v: View, re: number, y0: number, k: number): string {
  const p = PITCH * k,
    y = RACK_Y * k,
    z = ZR1 * k,
    m = Math.floor(re / p - 0.5),
    ps: P2[] = [v.pt([-re, y0, z]), v.pt([-re, y - 0.36 * p, z])];
  for (let i = -m; i <= m; i++)
    for (const [d, q] of [
      [-0.34, -0.36],
      [-0.17, 0.3],
      [0.17, 0.3],
      [0.34, -0.36],
    ])
      ps.push(v.pt([(i + d) * p, y + q * p, z]));
  ps.push(v.pt([re, y - 0.36 * p, z]), v.pt([re, y0, z]));
  return poly('pf-steel-f', ps);
}
/** 台車を受けるゴム。奥の軸の所と、手前の板の所 */
export function rubbers(v: View, d: 1 | -1, a: number, b: number, k: number): readonly [back: string, front: string] {
  const [x0, x1] = [Math.min(d * a, d * b), Math.max(d * a, d * b)],
    y = SHAFT_Y * k,
    q = 0.014 * k;
  return [
    v.box('pf-rub', x0, y - q, ZS * k - q, x1, y + q, ZS * k + q),
    v.box('pf-rub', x0, -0.052 * k, (ZF - 0.02) * k, x1, -0.012 * k, ZF * k),
  ];
}
