/** 3D モデルの地面。左が風車、右が家で、途中を省いた所には切れ目を入れる */
import { clamp, mix, type V3 } from './math';
import { type Color, hex, type Shape } from './shape';

/** 地面の奥行きの半分 */
export const DEEP = 8.4;
/** 切れ目の幅の半分 */
const GAP = 0.75;
const GRASS = hex('#6f8f55'),
  GRASS2 = hex('#87a263'),
  ROCK = hex('#8b8578'),
  SOIL = hex('#7a5b43'),
  SOIL2 = hex('#5f4735');
const bell = (v: number, s: number): number => Math.exp(-((v / s) ** 2));

export class Land {
  /** 切れ目の x */
  readonly gaps: readonly number[];
  /** 地面の幅の半分 */
  readonly half: number;

  /** 風車が −span、家が span にある */
  constructor(
    private readonly span: number,
    private readonly cuts: number,
  ) {
    this.half = span + 8.5;
    const from = 10.6 - span,
      to = span - 6.4,
      at = (k: number): number => (cuts === 1 ? 0.5 : (k + 0.18) / (cuts - 0.64));
    /* 地面の格子（0.25 きざみ）にそろえる */
    this.gaps = Array.from({ length: cuts }, (_, k) => Math.round(mix(from, to, at(k)) * 4) / 4);
  }

  near(x: number, d: number): boolean {
    return this.gaps.some((g) => Math.abs(x - g) < d);
  }
  /** 切れ目の間の山の高さ。長い電線ほど高くする */
  hills(x: number, z: number): number {
    const { gaps, cuts } = this,
      h = cuts === 2 ? 3.6 : 4.6;
    let sum = 0;
    for (let k = 0; k + 1 < cuts; k++) {
      const c = (gaps[k] + gaps[k + 1]) / 2,
        w = (gaps[k + 1] - gaps[k]) / 2;
      sum += h * bell(x - c + 0.4, w * 0.42) * bell(z + 6.2, 2.4);
      sum += h * 0.62 * bell(x - c - w * 0.5, w * 0.3) * bell(z + 5.4, 2);
      sum += h * 0.5 * bell(x - c + w * 0.62, w * 0.26) * bell(z + 5.8, 2);
    }
    return sum;
  }
  height(x: number, z: number): number {
    const px = -this.span,
      flat = clamp((Math.hypot((x - px - 0.6) / 3.4, (z - 0.6) / 3.2) - 0.8) / 0.5, 0, 1),
      h =
        1.7 * bell(x - (px - 5.4), 4.1) * bell(z + 4.6, 4.6) +
        1.4 * bell(x - (px + 0.5), 4.2) * bell(z + 8.2, 3) +
        0.9 * bell(x - this.span - 6, 4) * bell(z + 7, 3) +
        this.hills(x, z) +
        0.12 * Math.sin(x * 0.7) * Math.cos(z * 0.6 + 1);
    /* 風車の足元は平らにする */
    return h * flat;
  }
  private color(x: number, z: number): Color {
    const { gaps, cuts } = this,
      hilly = cuts > 1 && x > gaps[0] && x < gaps[cuts - 1],
      spots = 0.5 + 0.5 * Math.sin(x * 1.7 + Math.sin(z * 1.3) * 2) * Math.cos(z * 1.1),
      rock = 0.75 * clamp((this.height(x, z) - (hilly ? 1.5 : 3.6)) / (cuts > 1 ? 1.6 : 3.4), 0, 1),
      one = (i: 0 | 1 | 2): number => mix(mix(GRASS[i], GRASS2[i], spots * 0.55), ROCK[i], rock);
    return [one(0), one(1), one(2)];
  }

  draw(s: Shape): void {
    const { half } = this,
      nx = Math.round(half * 4),
      nz = 36,
      X = (i: number): number => -half + (2 * half * i) / nx,
      Z = (j: number): number => -DEEP + (2 * DEEP * j) / nz,
      on = (x: number, z: number): V3 => [x, this.height(x, z), z];
    /** 切り口の土。上の縁が p から q へ続く */
    const skirt = (p: V3, q: V3): void => {
      const under = ([x, , z]: V3, y: number): V3 => [x, y, z];
      s.quad(p, under(p, -0.55), under(q, -0.55), q, SOIL);
      s.quad(under(p, -0.55), under(p, -1.5), under(q, -1.5), under(q, -0.55), SOIL2);
    };
    for (let i = 0; i < nx; i++) {
      const x0 = X(i),
        x1 = X(i + 1);
      if (this.near((x0 + x1) / 2, GAP)) continue;
      for (let j = 0; j < nz; j++) {
        const z0 = Z(j),
          z1 = Z(j + 1);
        s.quad(on(x0, z1), on(x1, z1), on(x1, z0), on(x0, z0), this.color((x0 + x1) / 2, (z0 + z1) / 2));
      }
      skirt(on(x0, DEEP), on(x1, DEEP));
      skirt(on(x1, -DEEP), on(x0, -DEEP));
    }
    for (let j = 0; j < nz; j++) {
      const z0 = Z(j),
        z1 = Z(j + 1);
      for (const x of [-half, ...this.gaps.map((g) => g + GAP)]) skirt(on(x, z0), on(x, z1));
      for (const x of [half, ...this.gaps.map((g) => g - GAP)]) skirt(on(x, z1), on(x, z0));
    }
  }
}
