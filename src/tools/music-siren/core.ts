/**
 * サイレンの音の計算（DOM に依存しない）。
 * 回る筒と外側の筒の穴が重なった面積だけ空気が出る。遠くの音圧は、出る空気の量の変化の速さに比例する。
 * 穴の幅を周期に対する割合 a・b とすると、重なりの面積の n 番目の倍音は sinc(na)·sinc(nb) に比例する
 */
const TAU = Math.PI * 2;
const sinc = (x: number): number => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));

/** 音の高さ [Hz] = 穴の数 × 1 秒あたりの回転数 */
export const pitch = (holes: number, rps: number): number => holes * rps;

/** 内と外の穴の重なり。0（閉）〜1（全開）。p は穴の周期で数えた位置、a・b は穴の幅の割合 */
export function overlap(p: number, a: number, b: number): number {
  const d = Math.abs(p - Math.round(p)),
    lo = Math.min(a, b);
  return Math.max(0, Math.min(lo, (a + b) / 2 - d)) / lo;
}
/** 音圧の n 番目の倍音の強さ（なめらかにする前） */
export const harm = (n: number, a: number, b: number): number => n * sinc(n * a) * sinc(n * b);
/** 空気の通り道で変化がなまる周波数 [Hz] */
export const SOFT = 700;
export const soften = (f: number): number => 1 / Math.sqrt(1 + (f / SOFT) ** 2);

/** 入れる倍音の数を変えた、1 周期の波形の表 */
export const HS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 64, 128, 256, 512] as const;
export const LEN = 2048;
export function tables(a: number, b: number): Float32Array[] {
  const acc = new Float64Array(LEN + 1),
    out: Float32Array[] = [];
  let n = 1;
  const ref = harm(1, a, b);
  for (const h of HS) {
    for (; n <= h; n++) {
      const g = harm(n, a, b) / ref;
      if (Math.abs(g) < 1e-6) continue;
      for (let i = 0; i <= LEN; i++) acc[i] -= g * Math.sin((TAU * n * i) / LEN);
    }
    out.push(Float32Array.from(acc));
  }
  return out;
}

/** 鳴らす機械の種類 */
export type Kind = 'music' | 'hand' | 'rotor' | 'piston';
export interface Voice {
  /** 穴の数 */
  n: number;
  /** 軸の速さの比 */
  r: number;
}
export interface Setup {
  kind: Kind;
  voices: readonly Voice[];
  /** 内と外の穴の幅の割合 */
  a: number;
  b: number;
  /** 音圧が回転数の何乗で変わるか。0 は変わらない（圧縮空気を別に送る機械） */
  pow: number;
  /** 羽根で送るときの、基準の回転数 [回/秒] */
  ref: number;
  /** 空気の噴き出す雑音の強さ */
  hiss: number;
  /** 全体の大きさ */
  gain: number;
}
