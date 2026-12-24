/** 器具の全体から蛍光体の粉までを続けて拡大するカメラ。長さは mm で、原点は管の中心 */
import type { G } from './pen';

/** 管の内側と外側の半径 */
export const RIN = 15.38,
  ROUT = 16.25;
/** 器具の図と管の中の図で、電極がある所 */
export const CATHODE = -246;
/** 蛍光体の層の厚さ */
export const LAYER = 0.0205;

export interface Cam {
  x: number;
  y: number;
  /** 1 mm の画面での長さ [px] */
  s: number;
}
export const isPhone = (w: number): boolean => w < 620;
/** 器具・管の中・蛍光体の 3 か所の見せ方 */
export function stops(w: number, h: number): readonly [Cam, Cam, Cam] {
  const p = isPhone(w),
    s0 = (p ? w : w - 84) / 664,
    top = p ? 128 : h * 0.36,
    s1 = p ? 6.6 : (h * 0.57) / (2 * RIN),
    x = (p ? -281 : -299) + w / 2 / s1;
  return [
    { x: p ? 0 : 36 / s0, y: (h / 2 - top) / s0, s: s0 },
    { x, y: p ? (h * 0.21) / s1 : 0, s: s1 },
    { x: x - 5, y: RIN - (p ? 0.002 : 0.0065), s: p ? 5600 : 10500 },
  ];
}
/** 拡大の度合い z（0 器具・1 管の中・2 蛍光体）のカメラ。次に見る所を画面の中央へ寄せながら拡大する */
export function camAt(z: number, w: number, h: number): Cam {
  const c = stops(w, h),
    i = z >= 1 ? 1 : 0,
    a = c[i],
    b = c[i + 1],
    s = a.s * (b.s / a.s) ** (z - i),
    k = (a.s * (1 - z + i)) / s;
  return { x: b.x - (b.x - a.x) * k, y: b.y - (b.y - a.y) * k, s };
}

/** 描く先と、mm から画面の位置への変換 */
export class View {
  readonly phone: boolean;
  private readonly cam: Cam;
  constructor(
    readonly g: G,
    readonly w: number,
    readonly h: number,
    readonly z: number,
  ) {
    this.phone = isPhone(w);
    this.cam = camAt(z, w, h);
  }
  /** 1 mm の長さ [px] */
  get s(): number {
    return this.cam.s;
  }
  x(mm: number): number {
    return this.w / 2 + (mm - this.cam.x) * this.cam.s;
  }
  y(mm: number): number {
    return this.h / 2 + (mm - this.cam.y) * this.cam.s;
  }
  /** 画面の中央の mm での位置 */
  get cx(): number {
    return this.cam.x;
  }
  get cy(): number {
    return this.cam.y;
  }
  /** f の中を mm で描く */
  inMm(f: () => void): void {
    const { g } = this;
    g.save();
    g.translate(this.x(0), this.y(0));
    g.scale(this.s, this.s);
    f();
    g.restore();
  }
}
