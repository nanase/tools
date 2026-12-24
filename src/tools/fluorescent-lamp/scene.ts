/** 図が 1 コマで受け取る、点灯の状態 */
import type { Run } from './circuit';
import type { Gas } from './gas';
import type { Powder } from './powder';
import type { Wear } from './wear';

export interface Scene {
  on: boolean;
  wear: Wear;
  /** 蛍光体を塗っているか */
  coat: boolean;
  run: Run;
  /** 今の時刻の、記録の番号 */
  j: number;
  /** 放電の強さ・電極の熱さ・部屋を照らす明るさ */
  lit: number;
  heat: number;
  light: number;
  /** 接点が開いた直後の火花と高い電圧の見せ方 */
  spark: number;
  /** ゆっくり見せる交流の位相 [rad] と、電流の点の進み [px] */
  phase: number;
  shift: number;
  /** 図を動かしている時間 [s] と、水銀原子の拡大図の 1 周の時間 [s] */
  time: number;
  atom: number;
  /** ひもを引いた直後の動き */
  tug: number;
  gas: Gas;
  powder: Powder;
}
