/** 配色の変化の監視と、CSS 変数の読み出し */

/** data-theme の書き換えか端末の配色の変化で fn を呼ぶ。端末の配色は、data-theme で固定している間の変化も知らせる */
export function onThemeChange(fn: () => void): void {
  new MutationObserver(() => fn()).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => fn());
}

/**
 * el の CSS 変数を読む関数を返す。値は前後の空白を除き、空なら fallback にする。
 * 返した関数は呼んだ時点の値を読むので、配色が変わった後も使い回せる
 */
export function cssVars(el: Element = document.documentElement): (name: string, fallback?: string) => string {
  const style = getComputedStyle(el);
  return (name, fallback = '') => style.getPropertyValue(name).trim() || fallback;
}
