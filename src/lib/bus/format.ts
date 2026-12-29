/** シリアル通信のページ（I2C・SPI など）が共有する、値の表記 */

/** 1 バイトの 16 進（0x2A） */
export const hex = (v: number): string => `0x${v.toString(16).toUpperCase().padStart(2, '0')}`;

/** 周波数（kHz か MHz） */
export const fmtF = (f: number): string =>
  f < 1e6 ? `${Number((f / 1e3).toPrecision(3))} kHz` : `${Number((f / 1e6).toPrecision(3))} MHz`;

/** 結果欄の ✓ と ✗。cls は class の接頭辞（i2・sp）で、`<cls>-mk-ok`・`<cls>-mk-ng` が付く */
export const resultMark = (cls: string, ok: boolean): string =>
  `<span class="${cls}-mk-${ok ? 'ok' : 'ng'}" aria-hidden="true">${ok ? '✓' : '✗'}</span>`;
