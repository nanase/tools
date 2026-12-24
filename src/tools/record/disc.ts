/** 盤の寸法と時間。時間は「33 1/3 回転で刻んだときの秒」で数える */

/** 溝を刻む標本化周波数 [Hz] */
export const FS = 44100;
/** 33 1/3 回転で 1 回転にかかる時間 [s] */
export const TURN = 1.8;
/** 音の入る溝の、最も外と最も内の半径 [mm] */
export const R_OUT = 146,
  R_IN = 60;
/** 隣の溝までの距離 [µm] */
export const PITCH = 136;
/** 片面の長さ [s] */
export const SIDE = (((R_OUT - R_IN) * 1000) / PITCH) * TURN;
/** 1 秒ごとに内側へ進む距離 [mm] */
export const INWARD = PITCH / 1000 / TURN;

/** 時刻 t の溝の半径 [mm] */
export const radiusAt = (t: number): number => R_OUT - INWARD * t;
/** 半径 r [mm] の溝の時刻 [s] */
export const timeAt = (r: number): number => Math.max(0, (R_OUT - r) / INWARD);
/** 半径 r [mm] での溝の速さ [µm/s] */
export const speedAt = (r: number): number => (2 * Math.PI * r * 1000) / TURN;

/** プレーヤーの図での、溝の始まりにある針の角度 [rad]。音の揺れと図の傾きを合わせる */
export const TIP_AT = 0.88;
/** 傷のある角度（1 回転を 1 とする） */
export const SCRATCH_AT = 0.3;
