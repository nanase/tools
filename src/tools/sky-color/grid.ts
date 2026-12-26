/** 計算に使う波長 [nm]（25 nm ごとの 12 本） */
export const LAM: readonly number[] = Array.from({ length: 12 }, (_, i) => 400 + 25 * i);
/** 位相関数の表の角度の数。角度は 0° の近くを細かくとる（180 × u²） */
export const NANG = 128;
export const ANG: readonly number[] = Array.from({ length: NANG }, (_, i) => 180 * (i / (NANG - 1)) ** 2);
