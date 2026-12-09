/**
 * 対数の周波数軸の目盛り（DOM に依存しない）: 1〜9 × 10ⁿ の縦線と、10 の累乗のラベルの位置。
 * 10 × 6 div の表示窓（lib/ui/scope）に描く SVG の文字列も作る
 */
import { scopeFrame } from '../ui/scope';

/** 縦線 1 本。f は周波数、m は仮数（1 なら 10 の累乗） */
export interface DecadeLine {
  f: number;
  m: number;
}

/** lo より大きく hi より小さい 1〜9 × 10ⁿ を、小さい順に返す。lo が 0 以下なら空 */
export function decadeLines(lo: number, hi: number): DecadeLine[] {
  const out: DecadeLine[] = [];
  if (!(lo > 0)) return out;
  for (let d = Math.floor(Math.log10(lo)); d <= Math.ceil(Math.log10(hi)); d++)
    for (let m = 1; m < 10; m++) {
      const f = m * 10 ** d;
      if (f <= lo || f >= hi) continue;
      out.push({ f, m });
    }
  return out;
}

/** lo 以上 hi 以下の 10 の累乗を、小さい順に返す。lo が 0 以下なら空 */
export function decadePowers(lo: number, hi: number): number[] {
  const out: number[] = [];
  if (!(lo > 0)) return out;
  for (let d = Math.ceil(Math.log10(lo)); d <= Math.floor(Math.log10(hi)); d++) out.push(10 ** d);
  return out;
}

/** 縦線の SVG。10 の累乗は実線（gl）、間は点線（gl2）。X は周波数 → x、h は窓の高さ */
export function decadePaths(lines: readonly DecadeLine[], X: (f: number) => number, h: number): string {
  let g = '';
  for (const { f, m } of lines) g += `<path class="${m === 1 ? 'gl' : 'gl2'}" d="M${X(f).toFixed(1)} 0V${h}"/>`;
  return g;
}

/** 対数の周波数 lo〜hi（Hz）を窓の幅に置いた、ビルド時の目盛り全体 */
export function logGridSvg(lo: number, hi: number, h: number, X: (f: number) => number): string {
  return decadePaths(decadeLines(lo, hi), X, h) + scopeFrame(h);
}
