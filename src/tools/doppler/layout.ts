/** 夜の道の配置。乗り物と人は見やすい大きさに拡大し、位置と波は縮尺どおりに置く */
import { UNITS, type V3 } from './camera';
import type { SourceId } from './sources';

/** 街灯の間隔 */
export const LAMPS = 22;

/** 道幅の半分 */
export const roadHalf = (narrow: boolean): number => (narrow ? 5.6 : 4.8);

export interface Place {
  /** 1 m の長さ */
  unit: number;
  /** 電車の走る線路か */
  rail: boolean;
  /** 道幅の半分と、音源の通る線（y = 0）から道の中央までのずれ */
  half: number;
  shift: number;
  /** 音源・聞き手の位置と拡大率 */
  car: V3;
  carK: number;
  man: V3;
  manK: number;
  /** 聞き手が道のどちら側にいるか（1 は手前、−1 は奥） */
  side: 1 | -1;
}

/** 図の端までの長さ [m]。速い音源は横切るのに 5 秒かかるまで広げ、遠い聞き手も入れる */
export const viewHalf = (narrow: boolean, v: number, ly: number): number =>
  Math.max(narrow ? 32 : UNITS, 2.5 * v, Math.abs(ly) * 2.1);

/** xs・lx・ly は音源と聞き手の位置 [m]、half は図の端までの長さ [m] */
export function arrange(
  src: SourceId,
  narrow: boolean,
  p: { xs: number; lx: number; ly: number; half: number },
): Place {
  const unit = UNITS / p.half,
    rail = src === 'horn',
    half = roadHalf(narrow),
    /* 車は左側通行。右へ走る車の左は奥なので、道の中央は通る線より手前になる。電車は単線の中央を走る */
    shift = rail ? 0 : half / 2,
    side = p.ly < 0 ? -1 : 1,
    /* 縮尺が小さいとき、聞き手が車線に立って見えないように道の外へ出す */
    edge = half + side * shift + (rail ? 2.6 : 1.7),
    big = src === 'horn' ? 0.72 : src === 'siren' ? 1 : 1.35;
  return {
    unit,
    rail,
    half,
    shift,
    side,
    car: [p.xs * unit, 0, 0],
    carK: (narrow ? 2.6 : 1.7) * big,
    man: [p.lx * unit, side * Math.max(edge, Math.abs(p.ly) * unit), 0],
    manK: narrow ? 5.2 : 3,
  };
}

/** 人の目と頭の高さ [m] */
export const HEAD = 1.63;
