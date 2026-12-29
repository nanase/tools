/** bun run test の引数から、数ファイルだけのテストかを見分ける（scripts/heavy.ts がロックを取るかを決める） */

/** 当たるファイルがこの数までなら、ロックを取らない */
export const FEW_TESTS = 3;

/**
 * 当たるファイルが FEW_TESTS 以下か。files はテストのファイル（リポジトリからの道筋）。
 * vitest と同じく、引数の文字列を道筋に含むファイルを数える。オプションのすぐ後ろの引数は、オプションの値かもしれないので数えない
 * （絞っていないとみなし、ロックを取る側に倒す）
 */
export function fewTests(args: readonly string[], files: readonly string[], root: string): boolean {
  const filters = args
    .filter(
      (a, i) =>
        !a.startsWith('-') && !(args[i - 1]?.startsWith('-') && !args[i - 1]?.includes('=') && args[i - 1] !== '--'),
    )
    .map((a) => (a.startsWith(root) ? a.slice(root.length) : a).replace(/^\.?\//, '').replace(/:\d+$/, ''));
  if (!filters.length || filters.some((x) => x === '' || x === '.')) return false;
  return files.filter((f) => filters.some((x) => f.includes(x))).length <= FEW_TESTS;
}
