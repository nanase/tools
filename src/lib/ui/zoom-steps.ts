/**
 * 全体から分子や原子まで続けて拡大する図の、ホイール・2 本指・キーによる拡大の量。液晶・有機EL・白熱電球が使う。
 * 拡大の位置は 1 本の数で表す。0 が全体、3 が最も拡大した段で、段の中身はページが決める
 * （液晶と有機EL は画面・画素か数字・層・分子、白熱電球は全体・フィラメント・コイル・表面）
 */
import { clamp } from '../num/clamp';

export const MAX = 3;
/** 段で止めておく時間 [ms]。この間のホイールと指の動きは受け付けない */
export const HOLD = 320;
/** ページのスクロールから、ホイールを図の拡大に使い始めるまでの時間 [ms] */
export const CALM = 500;
/** ＋・− キーの 1 回分 */
export const KEY_STEP = 0.25;

/** ホイールの 1 回分を拡大の量にする。上へ回すと拡大する */
export function wheelStep(e: { deltaY: number; deltaMode: number; ctrlKey: boolean }): number {
  const px = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaMode === 2 ? e.deltaY * 300 : e.deltaY;
  /* トラックパッドの 2 本指は、Ctrl を押したホイールとして細かく届く */
  return -clamp(px, -120, 120) * (e.ctrlKey ? 0.005 : 0.0012);
}
/** 2 本指の間隔が from から to になったときの拡大の量。2 倍に広げると約 0.35 */
export const pinchStep = (from: number, to: number): number => (from > 0 && to > 0 ? Math.log(to / from) / 2 : 0);

/** from から to へ進む途中で段（0〜3 の整数）に届いたら、その段で止める */
export function stopAt(from: number, to: number): number {
  const next = to > from ? Math.floor(from + 1e-6) + 1 : Math.ceil(from - 1e-6) - 1;
  const passed = to > from ? to >= next : to <= next;
  return clamp(passed ? next : to, 0, MAX);
}

/** ホイールと指の動きをためて、拡大の行き先を決める */
export class Steps {
  private until = 0;
  /** ページが動いた時刻 [ms]。続けて届くホイールは、ページのスクロールとして扱う */
  scrolled = Number.NEGATIVE_INFINITY;

  /** goal を d だけ進めた行き先。段に届いたらその段で止め、しばらく動かさない */
  move(goal: number, d: number, now: number): number {
    if (!d || now < this.until) return goal;
    const to = stopAt(goal, goal + d);
    if (Number.isInteger(to) && to !== goal) this.until = now + HOLD;
    return to;
  }
  /** このホイールをページのスクロールに渡すか。全体（0）で縮小する向きか、ページを動かしている途中なら渡す */
  passes(goal: number, d: number, now: number): boolean {
    /* 段で止めている間は渡さない。「全体」に戻った勢いで、ページまで動くのを防ぐ */
    return now >= this.until && ((goal <= 0 && d < 0) || now - this.scrolled < CALM);
  }
}
