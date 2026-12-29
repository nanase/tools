/** UART のページの文字と時間の表記 */
import { errorCounts, type Got, type Sim } from './sim';

const glyph = (b: number): string => (b > 0x20 && b < 0x7f ? String.fromCharCode(b) : '');
/** 1 バイトを 1 文字で表す。空白は ␣、文字で表せない値は 16 進 */
export const show = (b: number): string =>
  b === 0x20 ? '␣' : glyph(b) || b.toString(16).toUpperCase().padStart(2, '0');

/** 受信したバイトの並び。文字として読めれば文字で、読めなければ 1 バイトずつ表す */
export function received(rx: readonly Got[]): string {
  const bytes = rx.map((r) => r.byte);
  try {
    const s = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(bytes));
    if (!/\p{Cc}/u.test(s)) return s;
  } catch {
    /* 文字として読めない並び */
  }
  return bytes.map(show).join(' ');
}

/** エラーの数の一覧。なければ「なし」 */
export function errorText(s: Sim): string {
  const { fe, pe, missed } = errorCounts(s);
  return (
    [
      fe && `フレーミング ${fe}`,
      pe && `パリティ ${pe}`,
      missed && `見逃し ${missed}`,
      s.cut && `送れないビット ${s.cut}`,
    ]
      .filter(Boolean)
      .join('・') || 'なし'
  );
}

export const fmtT = (t: number): string =>
  t < 1e-3
    ? `${Number((t * 1e6).toPrecision(3))} µs`
    : t < 1
      ? `${Number((t * 1e3).toPrecision(3))} ms`
      : `${Number(t.toPrecision(3))} s`;
/** 再生位置の時刻。最初のスタートビットを 0 とし、送り終わりで止める */
export const fmtPos = (s: Sim, t: number): string => fmtT(Math.max(0, Math.min(t, s.tx.at(-1)?.end ?? 0) - s.T));
/** 読み取れるずれの範囲（割合）の表記 */
export const fmtLimits = ([lo, hi]: readonly [number, number]): string =>
  `−${Math.abs(lo * 100).toFixed(1)}〜+${(hi * 100).toFixed(1)} %`;
