/** SPI のページの時間と不定のビットの表記 */
import { type Sim, shownSlaves, unsureBits } from './bus';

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

/** 不定のビットの数の言い方 */
export const fmtUnsureCount = (n: number): string => `${n} ビットが不定`;
/** 不定のビットの番号（比べるバイトの通しで 1 から）の言い方。3 つまでは番号を挙げ、それより多いときは数だけ */
export const fmtUnsure = (bits: readonly number[]): string =>
  bits.length > 3 ? fmtUnsureCount(bits.length) : `${bits.join('・')} ビット目が不定`;
/**
 * 結果の欄の「正しくは」の後ろに添える、不定のビットの一言（なければ空）。slave はスレーブの受信の欄。
 * デイジーチェーンの LED は番号が重なるので、数だけ挙げる
 */
export function unsureNote(s: Sim, slave: boolean): string {
  const bits = slave ? shownSlaves(s).flatMap((i) => unsureBits(s, i)) : unsureBits(s);
  if (!bits.length) return '';
  return `、${slave && s.chain ? fmtUnsureCount(bits.length) : fmtUnsure(bits)}`;
}
