/** 測位の式。衛星の位置 p [m] と擬似距離 rho [m] から、受信機の場所と時計のずれを求める */
import { add, len, sub, unit, type V3 } from './orbit';

/** 連立 1 次方程式を掃き出しで解く。解けなければ null */
function linear(m: readonly (readonly number[])[], y: readonly number[]): number[] | null {
  const n = y.length,
    a = m.map((row, i) => [...row, y[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-6) return null;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = a[r][c] / a[c][c];
      for (let j = c; j <= n; j++) a[r][j] -= k * a[c][j];
    }
  }
  return a.map((row, i) => row[n] / row[i]);
}

/**
 * 球が交わる点 x と、時計のずれを距離にした値 b [m]。x0 のまわりで式を直線とみなして解き、直しながら繰り返す（ニュートン法）。
 * 4 機なら b も求める。3 機では b を決められないので、0 とみなしたときの x だけを求める。解けなければ null
 */
export function solve(p: readonly V3[], rho: readonly number[], x0: V3): { x: V3; b: number } | null {
  let x = x0,
    b = 0;
  for (let k = 0; k < 16; k++) {
    const d = linear(
      p.map((q) => (p.length > 3 ? [...unit(sub(x, q)), 1] : unit(sub(x, q)))),
      p.map((q, i) => rho[i] - len(sub(x, q)) - b),
    );
    if (!d) return null;
    x = add(x, [d[0], d[1], d[2]]);
    b += d[3] ?? 0;
    /* 時計が 1 時間ずれると b は 10¹² m になり、数の刻みが 0.1 mm ほどになる */
    if (Math.hypot(...d) < 0.01) return { x, b };
  }
  return null;
}
