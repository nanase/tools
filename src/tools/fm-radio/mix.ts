/** a と b の間の、t（0〜1）の所の値 */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
