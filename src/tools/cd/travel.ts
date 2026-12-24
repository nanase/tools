/** ディスクの寸法と、再生位置・半径・回転数の関係（ECMA-130） */

/** 線速度 [m/s]。規格の 1.2〜1.4 m/s のうち、74 分の曲が入る 1.2 m/s とする */
export const SPEED = 1.2;
/** 1 秒に読むチャンネルビットの数 */
export const BIT_RATE = 4_321_800;
/** 隣り合うトラックの間隔 [µm] */
export const TRACK = 1.6;
/** 曲の始まりと、記録できる所の終わりの半径 [mm] */
export const R_IN = 25,
  R_OUT = 58;
/** 再生できる長さ [分] */
export const MINUTES = 74;

/** 半径 r [mm] を線速度 SPEED で読むときの回転数 [回/分] */
export const rpmAt = (r: number): number => (SPEED * 60_000) / (2 * Math.PI * r);
/** 半径 r [mm] を回転数 rpm で回したときの線速度 [m/s] */
export const speedAt = (r: number, rpm: number): number => ((rpm / 60) * 2 * Math.PI * r) / 1000;
/** 曲の初めから t [s] の所の半径 [mm]。らせんの長さ × 間隔 = 面積から求める */
export const radiusAt = (t: number): number => Math.sqrt(R_IN ** 2 + (SPEED * t * TRACK) / Math.PI);
/** 半径 r [mm] の所の、曲の初めからの時間 [s] */
export const timeAt = (r: number): number => (Math.PI * (r * r - R_IN ** 2)) / (SPEED * TRACK);
