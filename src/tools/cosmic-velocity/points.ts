/**
 * 背景の点。どれも決まった乱数で作る飾りで、実在の星の位置ではない。
 * 銀河系は、上から見た棒渦巻銀河の形を太陽の位置（中心から 8.2 kpc）に合わせて作る
 */
import { mulberry32 } from '@lib/num/rng';

/** 1 点の値の数: 位置 3・色 3・濃さ・大きさ */
export const POINT = 8;
type Rgb = readonly [number, number, number];
const TAU = 2 * Math.PI;

const starColor = (h: number): Rgb =>
  h < 0.2 ? [1, 0.78, 0.58] : h < 0.5 ? [1, 0.93, 0.84] : h < 0.8 ? [0.9, 0.94, 1] : [0.7, 0.82, 1];

function sphere(r: () => number): Rgb {
  const z = 2 * r() - 1,
    a = TAU * r(),
    q = Math.sqrt(1 - z * z);
  return [q * Math.cos(a), q * Math.sin(a), z];
}

/** 遠くの恒星・近くの恒星・遠くの銀河 */
export function starPoints(): Record<'far' | 'near' | 'galaxies', Float32Array> {
  const r = mulberry32(7),
    far: number[] = [],
    near: number[] = [],
    galaxies: number[] = [];
  for (let i = 0; i < 2600; i++) {
    const m = r() ** 7;
    far.push(...sphere(r), ...starColor(r()), 0.14 + 0.8 * m, 1.1 + 1.8 * m);
  }
  while (near.length < POINT * 900) {
    const p = [2 * r() - 1, 2 * r() - 1, 2 * r() - 1],
      d = Math.hypot(...p);
    if (d > 1 || d < 0.42) continue;
    const m = r() ** 3;
    near.push(...p, ...starColor(r()), 0.35 + 0.6 * m, 1.6 + 2.6 * m);
  }
  for (let i = 0; i < 420; i++) {
    const m = r() ** 4,
      col: Rgb = r() < 0.5 ? [1, 0.82, 0.62] : [0.68, 0.78, 1];
    galaxies.push(...sphere(r), ...col, 0.12 + 0.35 * m, 1.6 + 3.4 * m);
  }
  return { far: new Float32Array(far), near: new Float32Array(near), galaxies: new Float32Array(galaxies) };
}

/** 棒の傾き [rad]・腕の始まりの半径 [kpc]・腕の開き */
export const BAR = 0.48;
export const ARM_R = 3.2;
export const ARM_PITCH = Math.tan((12.5 * Math.PI) / 180);
/** 半径 R での腕 k の角度。銀河系の回転に引きずられる向きに巻く */
export const armAngle = (k: number, R: number): number => BAR + (k * Math.PI) / 2 - Math.log(R / ARM_R) / ARM_PITCH;

/** 銀河系の星と、ぼけた光。長さは kpc */
export function galaxyPoints(): Record<'stars' | 'haze', Float32Array> {
  const r = mulberry32(11),
    normal = (): number => {
      let s = -3;
      for (let i = 0; i < 6; i++) s += r();
      return s * Math.SQRT2;
    },
    stars: number[][] = [],
    haze: number[] = [];
  const at = (R: number, a: number, z: number): Rgb => [-R * Math.cos(a), R * Math.sin(a), z];

  for (let i = 0; i < 26000; i++) {
    const R = -3 * Math.log(1 - r() * 0.993),
      dense = R < 5 ? 0.22 + 0.13 * R : 0.9;
    const col: Rgb = R < 4 ? [1, 0.84, 0.62] : [0.86, 0.86, 0.95];
    stars.push([...at(R, TAU * r(), normal() * 0.13), ...col, (0.05 + 0.05 * r()) * dense, 0.1]);
  }
  for (let i = 0; i < 46000; i++) {
    const k = Math.floor(r() * 4),
      major = k % 2 === 0,
      R = ARM_R + (15.5 - ARM_R) * r() ** 1.25,
      w = (0.25 + 0.05 * R) * (major ? 1 : 0.85),
      a = armAngle(k, R) + (normal() * w * 0.75) / (R * 0.6),
      y = r(),
      col: Rgb = y < 0.62 ? [0.55, 0.72, 1] : y < 0.9 ? [0.9, 0.92, 1] : [1, 0.45, 0.55];
    stars.push([
      ...at(R + normal() * w * 0.6, a, normal() * 0.07),
      ...col,
      (major ? 0.13 : 0.075) * (0.5 + r()) * Math.exp(-(R - 3) / 11),
      y < 0.9 ? 0.09 : 0.17,
    ]);
  }
  /* 中心の棒とふくらみ */
  for (let i = 0; i < 15000; i++) {
    const u = normal() * 1.55,
      v = normal() * 0.52,
      z = normal() * 0.42;
    if (Math.abs(u) > 4.4) continue;
    const x = u * Math.cos(BAR) - v * Math.sin(BAR),
      y = u * Math.sin(BAR) + v * Math.cos(BAR);
    stars.push([-x, y, z, 1, 0.76, 0.46, 0.022 + 0.02 * r(), 0.11]);
  }
  for (let i = 0; i < 900; i++) {
    const R = -2.6 * Math.log(1 - r() * 0.985),
      core = R < 3.2,
      col: Rgb = core ? [1, 0.76, 0.48] : [0.42, 0.5, 0.78];
    haze.push(...at(R, TAU * r(), 0), ...col, (core ? 0.0075 : 0.022) * Math.exp(-R / 9), 3.4);
  }
  for (let i = 0; i < 700; i++) {
    const k = i % 4,
      R = ARM_R + 11 * r();
    haze.push(...at(R, armAngle(k, R), 0), 0.36, 0.52, 0.95, (k % 2 ? 0.02 : 0.034) * Math.exp(-(R - 3) / 9), 1.9);
  }
  /* 遠くから見るときは初めの何割かだけを描くので、並びを混ぜる */
  for (let i = stars.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [stars[i], stars[j]] = [stars[j], stars[i]];
  }
  return { stars: new Float32Array(stars.flat()), haze: new Float32Array(haze) };
}
