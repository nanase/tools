/** 負の数でも 0 以上 n 未満になる剰余 */
export const mod = (a: number, n: number): number => ((a % n) + n) % n;
