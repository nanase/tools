/** 図の下の操作と時間の操作の選択肢 */
import { SEC, V_MAX, V_MIN, V_ORBIT } from './view';

/** 時間の操作で動かせる年の範囲 */
export const FIRST_YEAR = 1992,
  LAST_YEAR = 2050;

/** 再生速度。[1 秒に進める年数, 表示] */
export const SPEEDS = [
  [0.0833, '1 か月/秒'],
  [0.25, '3 か月/秒'],
  [0.5, '半年/秒'],
  [2, '2 年/秒'],
] as const;

export interface Stop {
  id: string;
  name: string;
  /** 縮尺（画面の幅）[°]。ブラックホールの段階は画面の形で変わるので、代わりに目安を置く */
  v: number;
  /** 想像図の深さ */
  depth?: number;
  /** 狭い画面では出さない */
  less?: true;
}
export const STOPS: readonly Stop[] = [
  { id: 'all', name: '天の川', v: V_MAX },
  { id: 'sgr', name: 'いて座のあたり', v: 30, less: true },
  { id: 'core', name: '中心部', v: 0.5 },
  { id: 'cluster', name: '中心の星団', v: 24 * SEC, less: true },
  { id: 'orbit', name: '恒星の軌道', v: V_ORBIT },
  { id: 'ring', name: 'ブラックホール', v: V_MIN },
  { id: 'picture', name: '想像図', v: V_MIN, depth: 1 },
];

/** 縮尺ごとの、映している範囲の名前。上から順に、縮尺がこの値 [°] 以上なら使う */
export const PLACES: readonly (readonly [v: number, name: string])[] = [
  [200, '天の川の全体'],
  [60, '天の川の中心の方向'],
  [2.1, 'いて座のあたり'],
  [0.06, '銀河の中心部'],
  [11 * SEC, '中心の星団'],
  [0.012 * SEC, 'いて座A*を回る恒星'],
  [0, 'いて座A*（ブラックホール）'],
];
