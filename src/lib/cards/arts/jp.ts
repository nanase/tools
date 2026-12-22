import { mod, P, pl, r1 } from '../draw';

export const loop = 4;

/** 左上から斜めに折り返す順。[横の細かさ, 縦の細かさ] */
const ZZ: [number, number][] = Array.from({ length: 64 }, (_, i): [number, number] => [i % 8, i >> 3]).sort(
  ([a, b], [c, d]) => a + b - c - d || ((a + b) % 2 ? b - d : a - c),
);
/** 1 コマごとの、足した模様の数 */
const COUNT = [1, 2, 3, 4, 5, 6, 10, 20, 36, 64],
  BX = 75,
  TP = 14,
  TS = 11.8;
/** 元のブロック: 家。数字は濃さ */
const PIC = ['00099000', '00999900', '09999990', '99999999', '04444440', '04400440', '04400440', '04400440'];
const cs = (u: number, x: number): number => (u ? Math.SQRT2 : 1) * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
/** 模様ごとの重み */
const WT = ZZ.map(([u, v]) => {
  let w = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) w += ((+PIC[y][x] / 9) * cs(u, x) * cs(v, y)) / 64;
  return w;
});
/** COUNT のコマごとの、そこまでの模様を足したブロックの絵 */
const BLOCKS = COUNT.map((n) => {
  const lv: Record<number, string> = {};
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += WT[i] * cs(ZZ[i][0], x) * cs(ZZ[i][1], y);
      const q = Math.min(8, Math.max(0, Math.round(s * 8)));
      if (q) lv[q] = `${lv[q] ?? ''}M${BX + x * 5} ${4 + y * 5}h5v5h-5Z`;
    }
  return Object.entries(lv)
    .map(([q, d]) => P('fa', d, ` fill-opacity="${r1(+q / 8)}" shape-rendering="crispEdges"`))
    .join('');
});
const at = (k: number): number => 5 + k * TP;
/** 横 u・縦 v の細かさの模様。cos の符号が正の所だけを塗る */
const tile = (u: number, v: number): string => {
  const cut = (n: number): [number, number][] => {
    const e = [0, ...Array.from({ length: n }, (_, k) => ((k + 0.5) / n) * TS), TS];
    return e.slice(1).map((b, i) => [e[i], b]);
  };
  let d = '';
  cut(u).forEach(([x0, x1], i) => {
    cut(v).forEach(([y0, y1], j) => {
      if ((i + j) % 2 === 0)
        d += `M${r1(at(u) + x0)} ${r1(at(v) - 1.3 + y0)}h${r1(x1 - x0)}v${r1(y1 - y0)}h${r1(x0 - x1)}Z`;
    });
  });
  return d;
};
/** 見せるのは左上の 3×3 個だけ */
const SEEN = ZZ.map(([u, v], i) => ({ u, v, i })).filter(({ u, v }) => u < 3 && v < 3),
  TILES = SEEN.map(({ u, v, i }): [number, string] => [i, tile(u, v)]),
  BACK = SEEN.map(({ u, v }) => `M${at(u)} ${r1(at(v) - 1.3)}h${TS}v${TS}h-${TS}Z`).join('');

/* JPEG: 左は DCT の基底の模様の低い周波数の側 3×3 個（右・下ほど細かい）、右はそこまでの模様を実際の重みで足した 8×8 画素。
   太い線は足した順の道すじで、64 個を足すと元の絵に戻る */
export function art(t: number): string {
  const f = mod(Math.floor((mod(t, loop) / loop) * 14 + 1e-9) + 12, 14),
    k = Math.min(COUNT.length - 1, f),
    n = COUNT[k],
    on = TILES.filter(([i]) => i < n)
      .map(([, d]) => d)
      .join(''),
    off = TILES.filter(([i]) => i >= n)
      .map(([, d]) => d)
      .join(''),
    way = SEEN.filter(({ i }) => i < n).map(({ u, v }): [number, number] => [at(u) + TS / 2, at(v) - 1.3 + TS / 2]),
    [ex, ey] = way[way.length - 1];
  return (
    P('fb', BACK, ' fill-opacity=".12"') +
    P('fb', on, ' fill-opacity=".45"') +
    (off ? P('fc', off, ' fill-opacity=".25"') : '') +
    (n > 1 ? P('a', pl(way)) : '') +
    `<circle class="hd" cx="${r1(ex)}" cy="${r1(ey)}" r="3.6"/><circle class="ka" cx="${r1(ex)}" cy="${r1(ey)}" r="2.4"/>` +
    P('c', 'M54 24H67M62 19L67 24L62 29') +
    BLOCKS[k] +
    P('c', `M${BX} 4h40v40h-40Z`)
  );
}
