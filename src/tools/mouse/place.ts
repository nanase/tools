/**
 * 机の上の配置と視点。長さは mm。
 * 動かせる範囲のどこにマウスを置いても、ディスプレイの台と画面に重ならないように決める
 */
import { Cam, type P3 } from './matrix';

/** マウスの半分の幅と奥行き */
export const HALF = [31.5, 56.5] as const;
/** 面の縁と、マウスの間の余白 */
const RIM = 6;
/**
 * マウスの中心が動ける長さ（左右・前後）。
 * ディスプレイと同じ 16:9 にして、左右と前後でカーソルが同じ割合だけ動くようにする
 */
const RUN = [240, 135] as const;
/** 面の前後の中央 */
const MID = 6;
/** 面の中心 [x, z] と、半分の大きさ */
export const PAD = [0, MID, RUN[0] / 2 + HALF[0] + RIM, RUN[1] / 2 + HALF[1] + RIM] as const;
/** マウスの中心が動ける範囲 [左, 右, 奥, 手前] */
export const LIM = [-RUN[0] / 2, RUN[0] / 2, MID - RUN[1] / 2, MID + RUN[1] / 2] as const;
/** 台の円の半径と、画面から後ろへずらす量 */
export const STAND = { r: 36, back: 16 } as const;
/** ディスプレイの幅、画面の下の端の高さと前後の位置、後ろへ傾ける角度 [rad] */
export const MONITOR = { w: 306, y: 24, z: -224, tilt: 0.2 } as const;

/** 目・見る点・縦の画角 */
export type Pose = readonly [...P3, ...P3, number];
export const camOf = (p: Pose, aspect: number): Cam => new Cam([p[0], p[1], p[2]], [p[3], p[4], p[5]], p[6], aspect);

/** これより横長の図では、センサの画像を左下に縦長で置ける */
const ROOMY = 1.66;
export const isRoomy = (aspect: number): boolean => aspect > ROOMY;
/** 「内部構造」を、横長の図の視点で見せるか */
export const isWide = (aspect: number): boolean => aspect > 1.5;
/** 机の上を見下ろす視点。面の手前の辺が図の幅の 95% に収まるまで引く */
export function deskPose(aspect: number): Pose {
  const wide = isRoomy(aspect),
    tilt = 0.54,
    fov = 0.6,
    at: P3 = [0, wide ? 41 : 24, -66],
    c = Math.cos(tilt),
    s = Math.sin(tilt),
    front = (PAD[1] + PAD[3] - at[2]) * c - at[1] * s,
    far = Math.max(wide ? 700 : 800, PAD[2] / (Math.tan(fov / 2) * aspect * 0.95) + front);
  return [at[0], at[1] + far * s, at[2] + far * c, ...at, fov];
}
