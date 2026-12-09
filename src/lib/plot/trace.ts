/** 折れ線の間引き（DOM に依存しない） */

export interface TraceOptions {
  /** 180 以上跳ぶところ（位相の折り返し）で線を切る。既定は切らない */
  brk?: boolean;
  /** 描き始める点の番号。既定は 0。対数軸の DC（k = 0）を飛ばすなら 1 */
  from?: number;
  /** NaN の点: 'skip'（既定）は飛ばして前後をつなぎ、'cut' は線を切る */
  nan?: 'skip' | 'cut';
}

/**
 * 点列を折れ線（path の d）にする。0.5 px ごとの区画で最初・最小・最大・最後だけを残す（鋭い山を落とさない）。
 * xOf・vOf・yOf は点の番号 k から x・値、値から y
 */
export function decimatedPath(
  n: number,
  xOf: (k: number) => number,
  vOf: (k: number) => number,
  yOf: (v: number) => number,
  { brk = false, from = 0, nan = 'skip' }: TraceOptions = {},
): string {
  let d = '',
    bx: number | null = null,
    x0 = 0,
    f = 0,
    lo = 0,
    hi = 0,
    la = 0,
    c = 0,
    pv: number | null = null,
    mv = 'M';
  const flush = () => {
    if (bx === null) return;
    const X = x0.toFixed(1);
    d += `${mv}${X} ${f.toFixed(1)}`;
    if (c > 1) d += `L${X} ${lo.toFixed(1)}L${X} ${hi.toFixed(1)}L${X} ${la.toFixed(1)}`;
    mv = 'L';
    bx = null;
  };
  for (let k = from; k < n; k++) {
    const v = vOf(k);
    if (Number.isNaN(v)) {
      if (nan === 'cut') {
        flush();
        mv = 'M';
        pv = null;
      }
      continue;
    }
    if (brk && pv !== null && Math.abs(v - pv) >= 180) {
      flush();
      mv = 'M';
    }
    pv = v;
    const x = xOf(k),
      y = yOf(v),
      b = Math.round(x * 2);
    if (b !== bx) {
      flush();
      bx = b;
      x0 = x;
      f = lo = hi = la = y;
      c = 1;
    } else {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      la = y;
      c++;
    }
  }
  flush();
  return d;
}
