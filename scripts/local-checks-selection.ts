import {
  DEFAULT_WIDTHS,
  groupsOf,
  type Narrowed,
  narrowScope,
  pageHashes,
  type ScopeOpts,
  scopeOf,
  type Tree,
} from './local-checks-scope';

/** 範囲と代表を決める。全ページを調べるときも、変更による幅は残す */
export function selectScope(
  base: Tree,
  head: Tree,
  opts: ScopeOpts = {},
  all = false,
): Narrowed & { unreached: string[] } {
  const groups = [groupsOf(base, opts), groupsOf(head, opts)] as const;
  const pair = [...groups] as [(typeof groups)[0], (typeof groups)[1]];
  const full = scopeOf(base, head, opts, pair);
  const selected = narrowScope(base, head, full, opts, pair);
  if (all) {
    const hashes = pageHashes(head, groups[1]);
    return {
      scope: new Map(
        [...hashes].map(([p, units]) => [
          p,
          {
            units,
            widths: full.get(p)?.widths ?? [...DEFAULT_WIDTHS],
            why: full.has(p) ? (full.get(p)?.why ?? null) : { normal: [], menu: [] },
          },
        ]),
      ),
      reps: [],
      skipped: [],
      unreached: groups[1].unreached,
    };
  }
  return { ...selected, unreached: groups[1].unreached };
}

/** 代表に絞ったときの表示 */
export function representativeSummary(result: Narrowed): string {
  return result.skipped.length
    ? `代表 ${result.reps.length} ページ（関わる共通の変更は ${result.reps.length + result.skipped.length} ページ）`
    : '';
}
