/** 配線の発熱のページの時間軸の変換と目盛り */

/**
 * 時間軸。速い溶断（ミリ秒）と遅い冷却（数十分）を 1 本に収めるため、対数に近い目盛りにする。
 * u = ln(1 + t/t0) / ln(1 + te/t0)。t0 より短い所はほぼ等間隔、長い所は対数
 */
export interface TMap {
  t0: number;
  te: number;
  /** 線形（等間隔）の目盛り */
  lin?: boolean;
}
export const uOf = (m: TMap, t: number): number =>
  m.lin ? Math.max(0, t) / m.te : Math.log1p(Math.max(0, t) / m.t0) / Math.log1p(m.te / m.t0);
export const tOf = (m: TMap, u: number): number => {
  const v = Math.max(0, Math.min(1, u));
  return m.lin ? v * m.te : m.t0 * Math.expm1(v * Math.log1p(m.te / m.t0));
};
/** 時刻の短い表記 */
const fmtTime = (t: number): string =>
  t === 0
    ? '0'
    : t < 1
      ? `${Number((t * 1e3).toPrecision(2))} ms`
      : t < 60
        ? `${Number(t.toPrecision(2))} s`
        : `${Number((t / 60).toPrecision(2))} 分`;
/** 時間軸の目盛り。0 と、1・2・5 の刻みから重ならないものを選ぶ */
export function timeTicks(m: TMap, wpx: number): [number, string][] {
  if (m.lin) {
    /* 等間隔: 1・2・5 の刻みで 80 px 以上あける。60 秒より長ければ分の刻み */
    const n = Math.max(2, Math.floor(wpx / 80)),
      unit = m.te >= 120 ? 60 : 1,
      raw = m.te / unit / n,
      st = 10 ** Math.floor(Math.log10(raw)),
      step = ([1, 2, 5, 10].find((q) => q * st >= raw) ?? 10) * st * unit,
      r: [number, string][] = [];
    for (let t = 0; t <= m.te * 1.0001; t += step) r.push([t / m.te, fmtTime(Number(t.toPrecision(6)))]);
    return r;
  }
  const out: [number, string][] = [[0, '0']];
  let lastU = 0;
  for (let e = -4; e <= 4; e++)
    for (const k of [1, 2, 5]) {
      const t = k * 10 ** e,
        u = uOf(m, t);
      if (t > m.te * 1.0001) return out;
      if ((u - lastU) * wpx < 46) continue;
      out.push([u, fmtTime(t)]);
      lastU = u;
    }
  for (const t of [600, 1200, 1800, 3600]) {
    const u = uOf(m, t);
    if (t <= m.te * 1.0001 && (u - lastU) * wpx >= 46) {
      out.push([u, fmtTime(t)]);
      lastU = u;
    }
  }
  return out;
}
