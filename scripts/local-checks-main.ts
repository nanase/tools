import { TOOLS_FILE, type ToolsData } from './local-checks-facets';
import { ALLOW_FILE, allowFingerprint, directPages, type Groups, type Need, type Tree } from './local-checks-scope';

/** 共通の変更が理由にあるページ。直接の変更が同時にあっても数える */
export function commonPages(base: Tree, head: Tree, scope: Map<string, Need>, groups: [Groups, Groups]): string[] {
  const out: string[] = [];
  const allowGlobal = (tree: Tree) => (tree.oid(ALLOW_FILE) ? allowFingerprint(tree.read(ALLOW_FILE), '*') : '');
  const otherTools = (data: ToolsData, page: string) =>
    JSON.stringify({
      ...data,
      items: data.items.map((item) => (item.id === page ? { ...item, t: '', d: '' } : item)),
    });
  for (const [page, need] of scope) {
    const files = need.why
      ? [...new Set([...need.why.normal, ...need.why.menu])]
      : [...new Set([...(groups[1].own.get(page) ?? []), ...groups[1].global, ...groups[1].menu])].filter(
          (f) => base.oid(f) !== head.oid(f),
        );
    const shared = files.some((file) => {
      if (file === ALLOW_FILE && allowGlobal(base) !== allowGlobal(head)) return true;
      if (
        file === TOOLS_FILE &&
        (!groups[0].tools ||
          !groups[1].tools ||
          otherTools(groups[0].tools, page) !== otherTools(groups[1].tools, page))
      )
        return true;
      const one: Need = { units: { normal: 'x' }, widths: [], why: { normal: [file], menu: [] } };
      return !directPages(base, head, new Map([[page, one]]), groups).has(page);
    });
    if (shared) out.push(page);
  }
  return out.sort();
}

/** 前回の合格が使えないときは全ページ。共通の変更が多いときだけ範囲を調べる */
export function mainDecision(hasRecord: boolean, ancestor: boolean, commonCount: number): 'all' | 'skip' | 'scope' {
  if (!hasRecord || !ancestor) return 'all';
  return commonCount > 20 ? 'scope' : 'skip';
}
