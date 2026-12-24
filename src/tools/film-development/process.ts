/** 撮影からプリントまでの工程と、ある時点のフィルムの状態 */
import { clamp } from '@lib/num/clamp';
import { at20 } from './curve';

/** 手順。どおり・現像中に光が入る・定着を忘れる・先に定着する */
export type Course = 'none' | 'light' | 'nofix' | 'fixfirst';
export interface Setup {
  /** 露出のずれ [段] */
  ev: number;
  /** 現像液の温度 [°C] */
  c: number;
  /** 現像の時間 [分] */
  min: number;
  course: Course;
}
export const STAGES = ['撮影', '現像', '停止', '定着', '水洗', 'プリント'] as const;
/** 画面で見せる長さ [秒] */
const SECS = [1.8, 9, 1.6, 4, 1.6, 3];
export const TOTAL = SECS.reduce((a, b) => a + b, 0);
/** 現像の場面のうち、時計が進む割合。残りは、済んだ姿を見せる */
export const DEVELOP = 0.94;
/** 光が入る時点（現像の時間に対する割合） */
export const LEAK_AT = 0.35;

/** 工程 i の始まり [秒] */
export const startOf = (i: number): number => SECS.slice(0, i).reduce((a, b) => a + b, 0);
/** 秒から、工程の番号とその中の進み（0〜1）を求める */
export function stageAt(sec: number): [i: number, f: number] {
  let s = Math.max(0, sec);
  for (const [i, len] of SECS.entries()) {
    if (s < len) return [i, s / len];
    s -= len;
  }
  return [SECS.length - 1, 1];
}

export interface Film {
  /** 露出のずれ [段] */
  ev: number;
  /** 光が当たった割合 0〜1 */
  shot: number;
  /** 現像が進んだ時間（20 °C に直した分） */
  dev: number;
  /** 光が入ってから現像が進んだ時間（20 °C に直した分） */
  leak: number;
  /** 残っているハロゲン化銀 0〜1 */
  halide: number;
  /** 残った結晶が光で黒ずんだ度合い 0〜1 */
  stain: number;
  /** 印画紙に替わった割合 0〜1 */
  print: number;
}
const unit = (v: number): number => clamp(v, 0, 1);

export function filmAt(q: Setup, i: number, f: number): Film {
  const full = at20(q.min, q.c),
    done = i < 1 ? 0 : i === 1 ? unit(f / DEVELOP) : 1,
    first = q.course === 'fixfirst';
  let halide = i < 3 ? 1 : i === 3 ? unit(1 - f / 0.85) : 0;
  if (q.course === 'nofix') halide = 1;
  if (first) halide = i < 1 ? 1 : i === 1 ? unit(1 - f / 0.4) : 0;
  return {
    ev: q.ev,
    shot: i === 0 ? unit((f - 0.25) / 0.35) : 1,
    dev: first ? 0 : full * done,
    leak: q.course === 'light' ? full * Math.max(0, done - LEAK_AT) : 0,
    halide,
    stain: q.course !== 'nofix' || i < 4 ? 0 : i === 4 ? f : 1,
    print: i === 5 ? unit(f / 0.7) : 0,
  };
}
