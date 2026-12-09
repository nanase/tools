/** 衝突の計算の入出力の型: 条件・計算の情報・コマ・結果と、コマの転送に使う関数 */

import type { EjectaLaw, ImpactorKey, TargetKey } from './model';

export interface SimParams {
  /** 計算の範囲の基準の直径 [m] */
  D: number;
  /** 円柱の直径 [m] */
  Lc: number;
  /** 衝突の速度 [m/s] */
  v: number;
  thetaDeg: number;
  /** 表面重力 [m/s²] */
  g: number;
  target: TargetKey;
  impactor: ImpactorKey;
  /** 地表の大気の密度 [kg/m³]。大気なしは 0 */
  airRho: number;
  atmH: number;
  /** 天体の半径 [m] */
  R: number;
  /** 細かさ（天体より十分小さい衝突で D あたりの格子の数） */
  dxN: number;
  /** 岩の振動の強さ（音響流動化） */
  cVib: number;
  /** 格子を動かす時間の上限（√(D/g) の倍数） */
  tMaxF: number;
  /** 細かい噴出物 */
  ej: { law: EjectaLaw; a: number; Rc: number; n: number };
  /** 計算を終える時刻 [s]。省略時は軌道の周期の 10 倍 */
  tEnd?: number;
}

export interface SimInfo {
  n: number;
  nx: number;
  nyB: number;
  dx: number;
  /** 計算の範囲の幅 [m] */
  Rw: number;
  D: number;
  /** √(D/g) [s] */
  Tg: number;
  /** 地層の厚さ [m] */
  bandH: number;
  R: number;
  /** 粒子ごとの地層（8 は衝突体） */
  band: Uint8Array;
  /** 細かい噴出物の色を借りる粒子 */
  fragPar: Int32Array;
  /** 粒子の間隔が 2 倍の粒子（範囲の外側）なら 1 */
  coarse: Uint8Array;
  /** 波を吸収する層の幅 [m] */
  swW: number;
  swD: number;
  /** 範囲の外まで伝える波の格子。天体全体を解くときはない */
  wave: { nx: number; ny: number; dg: number; x0: number; y0: number } | null;
}

/**
 * 1 コマ分のデータ。岩の粒子（xy・heat・pr・jv）は第 3 段階では動かないので送らない
 * - xy: 位置（dx/16 刻み）。格子の上にない粒子は −32768
 * - heat: 温度（0–255 で 293–4293 K）
 * - pr: 下位 6 ビットが圧力（地圧を引いた分の対数）、上位 2 ビットが種類（0 岩、1 破片）
 * - jv: 体積の比 J × 64
 * - air: 飛んでいる物 [id, x, y, 種類（1 破片、2 蒸発）, 温度]。id は粒子の番号、n 以上は細かい噴出物
 * - land: このコマで着地した物 [id, x, y, 温度]
 * - wave: 範囲の外まで伝える波の圧力（pr と同じ対数の 0–63）
 */
export interface SimFrame {
  t: number;
  base: boolean;
  xy?: Int16Array;
  heat?: Uint8Array;
  pr?: Uint8Array;
  jv?: Uint8Array;
  surf?: Float32Array;
  wave?: Uint8Array;
  air: Float32Array;
  land: Float32Array;
}

export interface SimResult {
  step: number;
  /** 計算を終えた時刻 [s] */
  t: number;
  /** 岩の動きが止まった時刻 [s] */
  tFall: number;
  /** 戻ってくる噴出物がほぼ落ちた時刻 [s] */
  tDone: number;
  /** 完成したときの地表の高さ（列ごと） [m] */
  surf: Float32Array;
  /** 細かい噴出物の 99% が落ちた距離 [m] */
  farS: number;
  /** 細かい噴出物のうち飛び去った割合 */
  escFrac: number;
  /** 計算を終えたときに軌道に残っていた割合 */
  orbitFrac: number;
}

export const frameBuffers = (f: SimFrame): Transferable[] => {
  const b: Transferable[] = [f.air.buffer as ArrayBuffer, f.land.buffer as ArrayBuffer];
  for (const x of [f.xy, f.heat, f.pr, f.jv, f.surf, f.wave]) if (x) b.push(x.buffer as ArrayBuffer);
  return b;
};

export interface Sim {
  info: SimInfo;
  /** ms ミリ秒だけ進める。新しいコマを emit へ渡す。終わったら true */
  tick(ms: number, emit: (f: SimFrame) => void): boolean;
  result(): SimResult;
}
