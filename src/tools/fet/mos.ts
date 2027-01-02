/** MOSFET の電流。電圧は n チャネルの向きにそろえて渡す（p チャネルは符号を逆にする） */
export type Pol = 'n' | 'p';
/** 遮断領域・飽和領域・線形領域 */
export type Mode = 'off' | 'sat' | 'lin';
export interface Fet {
  /** しきい値電圧 [V]・電流の係数 [A/V²]・直列の抵抗 [Ω]・飽和領域の傾き [1/V] */
  vt: number;
  k: number;
  r: number;
  la: number;
}
/**
 * 小信号用の n は 2N7000 の標準値（onsemi）、p は BS250P の計算用の値（Diodes）、電力用の pw は IRLZ44 のオン抵抗（Vishay）から求めた。
 * 詳しくは SOURCES.md にある
 */
export const KIND = {
  n: { vt: 2.034, k: 0.458, r: 0.93, la: 0.008 },
  p: { vt: 3.193, k: 0.277, r: 2.74, la: 0.012 },
  pw: { vt: 1.5, k: 10.4, r: 0.0005, la: 0.004 },
} satisfies Record<string, Fet>;
export type Kind = keyof typeof KIND;
/** しきい値の近くをなめらかにつなぐ幅 [V] */
const SOFT = 0.045;
/** チャネルに粒を集める分の電圧 [V]。しきい値を超えた分で、下回ると 0 に近づく */
export const over = (f: Fet, vgs: number): number => {
  const u = (vgs - f.vt) / SOFT;
  return u > 40 ? vgs - f.vt : SOFT * Math.log1p(Math.exp(u));
};
/** ドレイン電流 [A]。直列の抵抗を除いた電圧で計算する。ドレインとソースの電位が逆なら、向きを入れ替えて求める */
export function ids(f: Fet, vgs: number, vds: number): number {
  if (vds < 0) return -ids(f, vgs - vds, -vds);
  const q = over(f, vgs),
    u = Math.min(vds, q);
  return f.k * (q * u - (u * u) / 2) * (1 + f.la * vds);
}
/** 直列の抵抗を除いた電圧から決める状態。電流が least [A] 未満なら遮断とみなす */
export const modeOf = (f: Fet, vgs: number, vds: number, id: number, least = 2e-4): Mode =>
  Math.abs(id) < least ? 'off' : vds < over(f, vgs) ? 'lin' : 'sat';
/** ゲート・ソース間 vgs [V]、ドレイン・ソース間 vds [V] を外から加えたときのドレイン電流 [A] */
export function drain(f: Fet, vgs: number, vds: number): number {
  let [a, b] = [0, vds / f.r];
  for (let n = 0; n < 50; n++) {
    const m = (a + b) / 2;
    if (ids(f, vgs - m * f.r, vds - m * f.r) > m) a = m;
    else b = m;
  }
  return a;
}
