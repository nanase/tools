/** 衝突の計算の入出力の型: 条件・計算の情報・コマ・結果と、コマの転送に使う関数 */

import type { EjectaLaw, ImpactorKey, TargetKey } from './model';
import type { WaveFrame } from './sim-wave';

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
  /** 粒子ごとの初めの深さ [m]（衝突体は 0） */
  depth: Float32Array;
  /** 細かい噴出物の色を借りる粒子 */
  fragPar: Int32Array;
  /** 粒子の間隔が 2 倍の粒子（範囲の外側）なら 1 */
  coarse: Uint8Array;
  /** 波を吸収する層の幅 [m] */
  swW: number;
  swD: number;
  /** 天体全体を解いたか */
  whole: boolean;
  /** 範囲の外まで伝わる波を追うのをやめる時刻 [s] */
  waveEnd: number;
  /** 衝撃波がクレーターの直径を進む時間（天体全体を解くときは、天体を横切る時間） [s] */
  tPass: number;
}

/**
 * 1 コマ分のデータ。岩の粒子（xy・heat・pr・jv）は第 3 段階では動かないので送らない
 * - xy: 位置（dx/16 刻み）。格子の上にない粒子は −32768
 * - heat: 温度（0–255 で 293–4293 K）
 * - pr: 下位 6 ビットが圧力（地圧を引いた分の対数。30 MPa から 1 TPa）、上位 2 ビットが種類（0 岩、1 破片）
 * - jv: 体積の比 J × 64
 * - air: 飛んでいる物 [id, x, y, 種類（1 破片、2 蒸発）, 温度]。id は粒子の番号、n 以上は細かい噴出物
 * - land: このコマで着地した物 [id, x, y, 温度]
 * - wave: 範囲の外まで伝わる波の圧力（対数の 0–255）。天体全体を解くときはない
 */
export interface SimFrame {
  t: number;
  base: boolean;
  xy?: Int16Array;
  heat?: Uint8Array;
  pr?: Uint8Array;
  jv?: Uint8Array;
  surf?: Float32Array;
  wave?: WaveFrame;
  /** 残った天体の自転の角度（時計回り）[rad] と中心。天体全体を解いた第 2 段階だけ */
  rot?: number;
  cx?: number;
  cy?: number;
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
  /** 天体全体を解いたときだけ: 残った天体の質量の割合（飛び去った割合・軌道の割合も、全体の質量に対する値） */
  left?: number;
  /** 衝突体を含む全体の質量（天体の質量を 1 とする） */
  total?: number;
  /** ばらけた岩の量が最大になった時刻 [s] */
  tPeak?: number;
  /** 残った天体の自転の周期 [s]（時計回りが正、回らなければ 0） */
  spin?: number;
}

export const frameBuffers = (f: SimFrame): Transferable[] => {
  const b: Transferable[] = [f.air.buffer as ArrayBuffer, f.land.buffer as ArrayBuffer];
  for (const x of [f.xy, f.heat, f.pr, f.jv, f.surf, f.wave?.p]) if (x) b.push(x.buffer as ArrayBuffer);
  return b;
};

export interface Sim {
  info: SimInfo;
  /** ms ミリ秒だけ進める。新しいコマを emit へ渡す。終わったら true */
  tick(ms: number, emit: (f: SimFrame) => void): boolean;
  result(): SimResult;
}
