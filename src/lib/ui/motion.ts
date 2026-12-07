let rm: MediaQueryList | undefined;
/** 動きを減らす設定の問い合わせ。import しただけでは matchMedia を呼ばず、初めて使うときに作る */
const query = (): MediaQueryList => (rm ??= matchMedia('(prefers-reduced-motion: reduce)'));

/**
 * 動きを減らす設定。matches は読むたびにその時点の設定を返す（MediaQueryList と同じ）。
 * change を受けるときも、初めて使う時点で問い合わせを作ってから登録する
 */
export const RM = {
  get matches(): boolean {
    return query().matches;
  },
  addEventListener(type: 'change', fn: (e: MediaQueryListEvent) => void): void {
    query().addEventListener(type, fn);
  },
};

/** 開閉の動き。動きを減らす設定では即座に切り替える */
export function fx(el: HTMLElement, frames: Keyframe[], ms: number, done?: () => void): void {
  if (RM.matches || !el.animate) {
    done?.();
    return;
  }
  el.animate(frames, { duration: ms, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = done ?? null;
}

export const POP_IN: Keyframe[] = [
  { opacity: 0, transform: 'translateY(-6px)' },
  { opacity: 1, transform: 'none' },
];
export const POP_OUT: Keyframe[] = [
  { opacity: 1, transform: 'none' },
  { opacity: 0, transform: 'translateY(-6px)' },
];
export const FADE_IN: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
export const FADE_OUT: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
