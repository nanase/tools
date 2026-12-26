/** 手本にした音源（RP2A03）の数値。出典は NESdev Wiki の APU の各ページ */
export const CPU = 1789773;
/** 画面の 1 コマ。曲のプログラムはふつう 1 コマに 1 回、音源の値を書き換える */
export const FPS = CPU / 29780.5;
export const pulsePeriod = (hz: number): number => Math.min(2047, Math.max(8, Math.round(CPU / (16 * hz) - 1)));
export const triPeriod = (hz: number): number => Math.min(2047, Math.max(2, Math.round(CPU / (32 * hz) - 1)));
export const pulseHz = (t: number): number => CPU / (16 * (t + 1));
export const triHz = (t: number): number => CPU / (32 * (t + 1));
export const DUTY = [0.125, 0.25, 0.5] as const;
export const DUTY_TX = ['12.5 %', '25 %', '50 %'] as const;
/** ノイズの周期（CPU のクロック数）。番号が小さいほど高い音 */
export const NOISE = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068] as const;
/** 1 コマの値の並び。s4 は 1 ならノイズの列を短くくり返す */
export const R = { h1: 0, v1: 1, d1: 2, h2: 3, v2: 4, d2: 5, h3: 6, v3: 7, p4: 8, v4: 9, s4: 10, size: 11 } as const;
export const CH = ['パルス波 1', 'パルス波 2', '三角波', 'ノイズ'] as const;
