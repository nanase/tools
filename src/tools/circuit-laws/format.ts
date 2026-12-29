/** 値と記号の表記、図に出す文 */
import { degree, HOT, type Kind, type Part, type Sol } from './net';

export const NAME: Readonly<Record<Kind, string>> = { bat: '電池', res: '抵抗器', wire: '導線' };
export const num = (v: number, d = 2): string => {
  const t = v.toFixed(d);
  return Number(t) === 0 ? (0).toFixed(d) : t.replace('-', '−');
};
/** 電流。1 A からは A で書く */
export const amp = (i: number): string =>
  Math.abs(i) >= 1000 ? `${num(i / 1000)} A` : `${num(i, Math.abs(i) >= 100 ? 1 : 2)} mA`;

/** 電流が大きすぎるときに、図の上へ出す文。大きすぎなければ null */
export function warning(parts: readonly Part[], s: Sol): { what: string; why: string } | null {
  if (!s.hot.size) return null;
  const bats = parts.filter((p) => p.k === 'bat').map((p) => s.i.get(p.id) ?? 0);
  /* 逆向きに電流が流れ込む電池があれば、電池どうしの電圧の差が原因 */
  const back = bats.some((i) => i < -HOT);
  return {
    what: back ? '電圧の違う電池どうしがつながっています。' : '電池がショートしています。',
    why: `${amp(Math.max(...bats.map(Math.abs)))} が流れ、発熱して危険です。電池の電圧も変わります。`,
  };
}

export type Law = 'ohm' | 'kcl' | 'kvl';
/** 法則の図を描けない回路で、図の代わりに出す文。描けるなら null。rings は閉回路の数 */
export function blank(law: Law, parts: readonly Part[], rings: number): string | null {
  if (!parts.some((p) => p.k === 'bat')) return '電池なし';
  if (law === 'ohm') return parts.some((p) => p.k === 'res') ? null : '抵抗器なし';
  if (law === 'kcl') return parts.some((p) => [p.a, p.b].some((n) => degree(parts, n) > 2)) ? null : '分岐点なし';
  return rings ? null : '閉回路なし';
}
