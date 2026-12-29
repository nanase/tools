/** 回路の組み替え。部品を置ける場所・値の段階・保存する形 */
import { COLS, col, type Kind, node, type Part, ROWS, row } from './net';

/** 抵抗 [kΩ] と電池の電圧 [V] の段階 */
export const OHMS: readonly number[] = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
export const VOLTS: readonly number[] = [1.5, 3, 4.5, 6, 7.5, 9];

/** 部品を 1 つ置ける、隣どうしの端子 */
export type Edge = readonly [a: number, b: number];
export const EDGES: readonly Edge[] = Array.from({ length: COLS * ROWS }, (_, n): Edge[] => [
  ...(col(n) + 1 < COLS ? [[n, n + 1] as const] : []),
  ...(row(n) + 1 < ROWS ? [[n, node(col(n), row(n) + 1)] as const] : []),
]).flat();
export const partAt = (parts: readonly Part[], [a, b]: Edge): Part | undefined =>
  parts.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
/** 読み上げに使う、場所の名前 */
export function edgeName([a, b]: Edge): string {
  const [c, r] = [Math.min(col(a), col(b)), Math.min(row(a), row(b))];
  return col(a) === col(b)
    ? `${['左', '中央', '右'][c]}の列の${r ? '下' : '上'}`
    : `${['上', '中央', '下'][r]}の行の${c ? '右' : '左'}`;
}

/** 値を 1 段変える。端では変わらない */
export function nudge(p: Part, now: number, d: 1 | -1): number {
  const list = p.k === 'res' ? OHMS : VOLTS,
    i = list.findIndex((x) => x >= now - 1e-6);
  return list[Math.max(0, Math.min(list.length - 1, i + d))];
}

const HEAD: Readonly<Record<Kind, string>> = { res: 'R', bat: 'E', wire: 'w' };
const FIRST: Readonly<Record<Kind, number>> = { res: 2, bat: 6, wire: 0 };
/** 場所 e に置いた部品。電池の ＋ は縦なら上、横なら右にする。old を移すときは今の向きを保つ */
export function placed(parts: readonly Part[], kind: Kind, [a, b]: Edge, old?: Part): Part {
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)],
    upright = col(a) === col(b);
  if (old) {
    /* 縦の上向きと横の右向きを、同じ向きとみなす */
    const plus = col(old.a) === col(old.b) ? old.b < old.a : old.b > old.a,
      down = upright ? plus : !plus;
    return { ...old, a: down ? hi : lo, b: down ? lo : hi };
  }
  let i = 1;
  while (parts.some((p) => p.id === `${HEAD[kind]}${i}`)) i++;
  return { id: `${HEAD[kind]}${i}`, k: kind, a: upright ? hi : lo, b: upright ? lo : hi, v: FIRST[kind] };
}

type Row = readonly [id: string, k: Kind, a: number, b: number, v: number];
/** 保存する形 */
export const pack = (parts: readonly Part[]): Row[] => parts.map(({ id, k, a, b, v }) => [id, k, a, b, v]);
/** 保存した形を部品に戻す。形が違えば null */
export function unpack(raw: unknown): Part[] | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const parts: Part[] = [];
  for (const q of raw) {
    if (!Array.isArray(q) || q.length !== 5) return null;
    const [id, k, a, b, v] = q as unknown as Row;
    if (typeof id !== 'string' || !/^[REw]\d{1,2}$/.test(id) || (k !== 'res' && k !== 'bat' && k !== 'wire'))
      return null;
    if (HEAD[k] !== id[0] || parts.some((p) => p.id === id)) return null;
    if (!EDGES.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) || partAt(parts, [a, b])) return null;
    if (k === 'wire' ? v !== 0 : !(k === 'res' ? OHMS : VOLTS).includes(v)) return null;
    parts.push({ id, k, a, b, v });
  }
  return parts;
}
