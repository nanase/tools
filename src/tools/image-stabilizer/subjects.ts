/**
 * 被写体の写真（DOM に依存しない）。写真の出どころと、切り出し方は SOURCES.md にある。
 * 1 枚の写真を、全体から細かい所まで 4 段に切り出して持ち、写る範囲に合う段だけを読む
 */
import { clamp } from '@lib/num/clamp';
import type { Axis2 } from './shake';

/** 写真の全体が写る焦点距離 [mm] */
export const BASE_F = 50;
export type SubjectId = 'clock' | 'board' | 'wheel' | 'night' | 'tram';
export interface Subject {
  id: SubjectId;
  name: string;
  /** メニューに出す、ぶれの見え方 */
  note: string;
  /** ねらう所。写真の左上を (0, 0)、右下を (1, 1) とする */
  at: Axis2;
  /** 拡大して見る所の中心 */
  loupe: Axis2;
  /** 動く被写体の横向きの速さ ÷ 距離 [1/秒]。左向きが負 */
  speed?: number;
  /** 明かりの明るさ。写真の白い所を、この倍率まで明るく戻して露光する */
  glow?: number;
}
/** 路面電車の速さ [m/s] と、カメラからの距離 [m] */
export const TRAM = { speed: 25 / 3.6, away: 52 };

export const SUBJECTS: readonly Subject[] = [
  {
    id: 'clock',
    name: '時計塔',
    note: '文字盤の数字とれんがの目地が、ぶれると消える',
    at: [0.375, 0.245],
    loupe: [0.35, 0.19],
  },
  {
    id: 'board',
    name: 'バス停',
    note: '時刻表の細かい字が、少しのぶれで読めなくなる',
    at: [0.485, 0.555],
    loupe: [0.49, 0.574],
  },
  { id: 'wheel', name: '観覧車', note: 'ぶれの向きによって、細い骨組みが消える', at: [0.38, 0.24], loupe: [0.32, 0.2] },
  {
    id: 'night',
    name: '夜の橋',
    note: '小さな明かりが線になり、揺れの軌跡が写る',
    at: [0.54, 0.47],
    loupe: [0.556, 0.519],
    glow: 30,
  },
  {
    id: 'tram',
    name: '走る路面電車',
    note: 'カメラの揺れを止めても、電車は流れて写る',
    at: [0.365, 0.55],
    loupe: [0.392, 0.575],
    speed: -TRAM.speed / TRAM.away,
  },
];
export const subjectOf = (id: SubjectId): Subject => SUBJECTS.find((s) => s.id === id) ?? SUBJECTS[0];

/** 写真の中の四角。左上の位置と、幅・高さ（写真の全体に対する割合。縦と横で同じ） */
export interface Area {
  x: number;
  y: number;
  size: number;
}
const around = ([x, y]: Axis2, size: number): Area => ({
  x: clamp(x - size / 2, 0, 1 - size),
  y: clamp(y - size / 2, 0, 1 - size),
  size,
});
/** 切り出した段の、写真の全体に対する幅。100・200・400 mm の写る範囲（1/2・1/4・1/8）に、ぶれる分の余白を足してある */
export const LEVELS = [1, 0.64, 0.33, 0.17] as const;
export const cropOf = (s: Subject, level: number): Area => around(s.at, LEVELS[level]);
/** 焦点距離 f で写る範囲。ねらう所を中央に置き、写真の端に当たるならずらす */
export const frameOf = (s: Subject, f: number): Area => around(s.at, BASE_F / f);
/** 拡大した写真に写る範囲。h は高さを横に合わせた割合（正方形に写すため、縦は 3/2 倍になる） */
export const loupeOf = (s: Subject, f: number, zoom: number): Area => {
  const size = BASE_F / f / zoom;
  return { x: s.loupe[0] - size / 2, y: s.loupe[1] - (size * 3) / 4, size };
};
/** 範囲のまわりへ reach（写る幅に対する割合）だけずれても足りる、いちばん細かい段 */
export function levelFor(s: Subject, a: Area, tall: number, reach: number): number {
  const m = a.size * reach;
  for (let k = LEVELS.length - 1; k > 0; k--) {
    const c = cropOf(s, k);
    if (
      a.x - m >= c.x &&
      a.y - m * tall >= c.y &&
      a.x + a.size + m <= c.x + c.size &&
      a.y + (a.size + m) * tall <= c.y + c.size
    )
      return k;
  }
  return 0;
}
