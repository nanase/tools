/** 回数と時間の表記。どちらも常用対数で受け取る */
export const sup = (L: number, u = ''): string => {
  let e = Math.floor(L),
    m = 10 ** (L - e);
  if (m >= 9.95) {
    m = 1;
    e++;
  }
  if (e >= 1e6) return `10^(${tower(e)})${u}`;
  return `${m.toFixed(1)}×10<sup>${e.toLocaleString('en-US')}</sup>${u}`;
};
/** 大きな指数。右上に重ねると読めないので、かっこの中に普通の大きさで書く */
const tower = (e: number): string => {
  let k = Math.floor(Math.log10(e)),
    m = e / 10 ** k;
  if (m >= 9.95) {
    m = 1;
    k++;
  }
  return `${m.toFixed(1)}×10<sup>${k}</sup>`;
};
export function count(L: number): string {
  if (Number.isNaN(L)) return '—';
  if (L === Infinity) return '計算できない大きさ';
  const v = 10 ** L;
  if (v < 99.95) return String(Number(v.toFixed(1)));
  if (L < 7) return Math.round(v).toLocaleString('en-US');
  return sup(L);
}
export const times = (L: number): string => {
  if (!Number.isFinite(L)) return '—';
  if (L < -3) return '0.001 倍未満';
  if (L < 3) return `${Number((10 ** L).toPrecision(3)).toLocaleString('en-US')} 倍`;
  return L < 6 ? `${Math.round(10 ** L).toLocaleString('en-US')} 倍` : `${sup(L)} 倍`;
};
const YEAR = Math.log10(365.25 * 86400);
const U: [number, string][] = [
  [-9, 'ns'],
  [-6, 'µs'],
  [-3, 'ms'],
  [0, '秒'],
  [Math.log10(60), '分'],
  [Math.log10(3600), '時間'],
  [Math.log10(86400), '日'],
  [YEAR, '年'],
  [YEAR + 4, '万年'],
  [YEAR + 8, '億年'],
];
export function time(L: number): string {
  if (Number.isNaN(L)) return '—';
  if (L === -Infinity) return '0 秒';
  if (L === Infinity) return '計算できない長さ';
  if (L < -9.3) return '1 ns 未満';
  if (L > YEAR + 12) return sup(L - YEAR, ' 年');
  let i = U.length - 1;
  while (i > 0 && L < U[i][0] - 1e-6) i--;
  const v = 10 ** (L - U[i][0]);
  return `${v >= 99.5 ? Math.round(v).toLocaleString('en-US') : Number(v.toPrecision(2))} ${U[i][1]}`;
}
