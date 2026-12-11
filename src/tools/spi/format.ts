/** SPI のページの時間の表記 */

export const fmtT = (s: number): string => {
  const a = Math.abs(s);
  return a < 1e-6
    ? `${Number((s * 1e9).toFixed(1))} ns`
    : a < 1e-3
      ? `${Number((s * 1e6).toPrecision(3))} µs`
      : `${Number((s * 1e3).toPrecision(3))} ms`;
};

/** MISO の余裕の表記。0 をわずかに下回る値は、失敗なのに 0 ns と出ないように、有効 1 桁で負と分かるようにする */
export const fmtMargin = (s: number): string =>
  s < 0 && Number((s * 1e9).toFixed(1)) === 0 ? `${Number((s * 1e9).toPrecision(1))} ns` : fmtT(s);
