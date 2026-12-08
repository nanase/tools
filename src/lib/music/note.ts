/** 平均律の周波数と音名・鍵盤の黒鍵（DOM に依存しない） */

/** 平均律の周波数（A4 = 440 Hz） */
export const noteHz = (n: number): number => 440 * 2 ** ((n - 69) / 12);
const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
/** 音名（C4 = 60） */
export const noteName = (n: number): string => `${NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
/** 黒鍵か */
export const isBlack = (n: number): boolean => [1, 3, 6, 8, 10].includes(((n % 12) + 12) % 12);
