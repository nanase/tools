/** 図のために、書いたデータの中身を標本ごとに読む */
import { type Encoded, type Frame, fold, predict, type Sub } from './codec';

/** 図に出すチャンネル。差ではないほうを選ぶ */
export function mainSub(f: Frame): { s: Sub; name: string } {
  if (f.pairing === 'mono') return { s: f.subs[0], name: '' };
  if (f.pairing === 'sr') return { s: f.subs[1], name: '右の音' };
  return { s: f.subs[0], name: f.pairing === 'ms' ? '左右の平均' : '左の音' };
}
/** 標本 i を書くビット。raw は値をそのまま書く分、q と b はライス符号の前半と後半 */
export interface Code {
  raw: boolean;
  q: string;
  b: string;
}
const bin = (v: number, n: number): string => (n ? (v >>> 0).toString(2).padStart(32, '0').slice(32 - n) : '');
const part = (s: Sub, i: number): number => Math.floor(i / (s.res.length >> s.rice.po));
export function codeOf(s: Sub, i: number): Code {
  if (s.kind === 'constant') return { raw: true, q: '', b: i ? '' : bin(s.x[0], s.depth) };
  if (s.kind === 'verbatim' || i < s.order) return { raw: true, q: '', b: bin(s.x[i], s.depth) };
  const p = part(s, i),
    k = s.rice.k[p];
  if (k < 0) return { raw: false, q: '', b: bin(s.res[i], s.rice.raw[p]) };
  const u = fold(s.res[i]);
  return { raw: false, q: `${'0'.repeat(Math.min(200, Math.floor(u / 2 ** k)))}1`, b: bin(u, k) };
}
export const riceK = (s: Sub, i: number): number => (s.rice.k.length ? s.rice.k[part(s, i)] : -1);
export const predAt = (s: Sub, i: number): number | null =>
  s.kind === 'constant' || s.kind === 'verbatim' || i < s.order ? null : predict(s.x, i, s.coef, s.shift);
/** 標本 i のあるブロックと、ブロックの中の番号 */
export function at(e: Encoded, i: number): { f: Frame; j: number } {
  const f = e.frames[Math.min(e.frames.length - 1, Math.floor(i / e.frames[0].n))];
  return { f, j: i - f.start };
}
