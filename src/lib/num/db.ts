/** パワーを dB にする（0 は −200 dB） */
export const toDb = (p: number): number => 10 * Math.log10(p + 1e-20);
