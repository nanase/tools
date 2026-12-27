/**
 * 景色の見る向きと画像。上は z。
 * カメラの向きと場所は、画像を描いたときの値（ショーウィンドウ・液晶の画面）か、周りの画像の太陽の向きから決めた値（青空）
 */
import type { SceneId } from './cases';
import { D2R, type P3 } from './vec';

/** 列は画面の右・上・後ろの向き */
export type M3 = readonly number[];
export interface Shot {
  cam: M3;
  pos: P3;
  /** 縦の画角の半分の正接。図の幅では変えない */
  tan: number;
}
/** 北（+y）から右回りの向き az と仰角 el [度] を見るカメラ */
export function look(az: number, el: number): M3 {
  const [a, e] = [az * D2R, el * D2R];
  const [s, c] = [Math.sin(a), Math.cos(a)];
  return [c, -s, 0, -s * Math.sin(e), -c * Math.sin(e), Math.cos(e), -s * Math.cos(e), -c * Math.cos(e), -Math.sin(e)];
}

/** 空の画像の太陽の向き [度] */
const SUN = { az: 36.167, el: 54.185 } as const;
/** 空の画像の範囲 [度]。真ん中の向き・左右の半分・上と下の仰角 */
export const SKY = { az: SUN.az + 172, half: 56, top: 56, low: -6 } as const;
export const SUN_DIR: P3 = [
  Math.sin(SUN.az * D2R) * Math.cos(SUN.el * D2R),
  Math.cos(SUN.az * D2R) * Math.cos(SUN.el * D2R),
  Math.sin(SUN.el * D2R),
];
/** 描いた画像の縦横比 */
const FRAME = 16 / 9;
/** 横の画角 fov [度] で描いた画像の、縦の画角の半分の正接 */
const tall = (fov: number): number => Math.tan((fov / 2) * D2R) / FRAME;

/** 池で見下ろす所と、そこまでの長さ [m] */
const POND = { y: 2.15, far: 2.35 } as const;
export function shotOf(id: SceneId, pitch: number): Shot {
  if (id === 'pond') {
    /* 同じ所を見下ろすように、角度に合わせて手前へ動かす */
    const p = pitch * D2R;
    return {
      cam: look(0, -pitch),
      pos: [0, POND.y - POND.far * Math.cos(p) * 0.99, POND.far * Math.sin(p)],
      tan: 0.4,
    };
  }
  return SHOTS[id];
}
const SHOTS: Record<Exclude<SceneId, 'pond'>, Shot> = {
  sky: { cam: look(SKY.az, 24), pos: [0, 0, 1.55], tan: 0.52 },
  shop: {
    cam: [0.589172, -0.808008, 0, 0.0136, 0.009916, 0.999858, -0.807893, -0.589089, 0.016831],
    pos: [-2.5, -1.75, 1.55],
    tan: tall(50),
  },
  screen: {
    cam: [0.999783, -0.020829, 0, 0.007265, 0.348698, 0.937207, -0.019521, -0.937004, 0.348773],
    pos: [-0.02, -0.62, 0.38],
    tan: tall(44),
  },
};

export interface Texture {
  file: string;
  /** 端で繰り返す向き */
  wrap?: 'x' | 'xy';
  /** 小さく映るとき用の縮小した絵を使う */
  mip?: boolean;
}
/** シェーダの uA・uB・uC に入る順 */
export const TEXTURES: Readonly<Record<SceneId, readonly Texture[]>> = {
  pond: [
    { file: 'lake', wrap: 'x', mip: true },
    { file: 'bed', wrap: 'xy', mip: true },
    { file: 'koi', mip: true },
  ],
  shop: [{ file: 'shop' }, { file: 'street', wrap: 'x' }],
  sky: [{ file: 'sky' }],
  screen: [{ file: 'desk' }, { file: 'screen' }],
};
/** 振動のマークを表示する明るさの下限 */
export const GLOWS: Readonly<Record<SceneId, number>> = { pond: 0.0005, shop: 0.004, sky: 0.03, screen: 0.004 };

/** 泳ぐ鯉。場所・向き・尾の振りの位相 */
export interface Fish {
  x: number;
  y: number;
  h: number;
  p: number;
}
export const fishes = (): Fish[] =>
  Array.from({ length: 7 }, (_, i) => ({ x: -1.1 + i * 0.42, y: 1.35 + ((i * 0.77) % 1.7), h: i * 1.7, p: i }));
/** 鯉を dt [s] だけ泳がせる。離れすぎたら、見下ろす所へ向きを変える */
export function swim(fs: Fish[], t: number, dt: number): void {
  for (const [i, f] of fs.entries()) {
    const v = 0.1 + 0.035 * Math.sin(t * 0.4 + i * 2);
    const home = Math.atan2(POND.y - f.y, -f.x) - f.h;
    const side = Math.sin(home);
    const far = Math.hypot(f.x / 1.25, (f.y - POND.y) / 0.85) > 1;
    f.h += (Math.sin(t * 0.31 + i * 1.9) * 0.28 + (far ? Math.sign(side) * 0.55 : 0)) * dt;
    f.x += Math.cos(f.h) * v * dt;
    f.y += Math.sin(f.h) * v * dt;
    f.p += dt * 5.5 * (0.7 + v * 4);
  }
}
