import { LiveAction } from '../src/tools/piano-action/live';
import { REG0 } from '../src/tools/piano-action/model';
import { simulate } from '../src/tools/piano-action/sim';

/** 既定の整調の静止の姿勢と、それから作った打鍵 */
export const base = simulate('forte', REG0);
export const live = (kind: 'forte' | 'piano' = 'forte') => new LiveAction(base, kind);
/** t [s] だけ進める。止まっている間は進まないので、呼んだ分だけ時間が経ったことにする */
export const go = (a: LiveAction, t: number) => a.advance(t);
/** 離して静止に戻るまで進める */
export function toRest(a: LiveAction): void {
  for (let i = 0; i < 300 && !a.done; i++) a.advance(0.01);
}
