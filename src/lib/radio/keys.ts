/** role="slider" のつまみのキー操作 */

/** 大きく動かすときの刻みの数 */
const BIG = 5;
const STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: BIG,
  PageDown: -BIG,
  End: Number.POSITIVE_INFINITY,
  Home: Number.NEGATIVE_INFINITY,
};

/** 押したキーで動かす刻みの数。増えるほうが +、Shift と矢印は大きく、端までは ±∞。動かすキーでなければ 0 */
export function keySteps(e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>): number {
  if (e.ctrlKey || e.metaKey || e.altKey) return 0;
  const n = STEPS[e.key] ?? 0;
  return e.shiftKey && Math.abs(n) === 1 ? n * BIG : n;
}
