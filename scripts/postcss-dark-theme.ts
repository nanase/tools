/**
 * 暗い配色の規則を 1 回だけ書けるようにする PostCSS のプラグイン（astro.config.ts の vite.css.postcss.plugins に入れる）。
 * 暗い配色は、OS の設定が暗のとき（配色を明に固定していない）と、配色を暗に固定したときの 2 通りで適用する。
 * ソースには `@media (--dark){…}` の中に 1 回だけ書き、ビルドで次の 2 つに広げる。
 *
 *   @media (--dark){:root{--a:#000}.x{fill:#fff}}
 *   ↓
 *   @media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--a:#000}:root:not([data-theme="light"]) .x{fill:#fff}}
 *   :root[data-theme="dark"]{--a:#000}
 *   :root[data-theme="dark"] .x{fill:#fff}
 *
 * - セレクタが :root で始まるなら :root の直後に条件を足し、それ以外は先頭に「:root＋条件」と空白を足す
 * - 固定の規則は @media の直後に、元の順で置く
 * - `@media (--dark)` の中に置けるのは、宣言とコメントだけを持つ規則に限る。ほかの形はビルドを止める
 *   - 規則の中への入れ子（& を含むセレクタ）、html で始まるセレクタ、data-theme を含むセレクタも止める
 * - `@media (prefers-color-scheme:dark)` と直接書いた規則は触らない。OS の設定が暗のときだけ適用したい規則はこちらで書く
 *
 * light-dark() を使わないのは、color-scheme を固定した要素（常に暗い表示窓など）で結果が変わるため。
 *
 * (--dark) は @custom-media で定義しない。@custom-media は media の条件の別名にしかならず、
 * 固定の規則（[data-theme="dark"] のセレクタ）を作れないため。
 * ほかに postcss-custom-media を入れるときは、このプラグインを先に置く。(--dark) を広げてから、ほかのプラグインへ渡すため。
 * このプラグインは Once で書き換えるので、ほかのプラグインの訪問（AtRule など）より前に済む。
 */
import type { AtRule, Node, PluginCreator, Rule } from 'postcss';

/** 端末の設定が暗のとき（@media の中）に足す条件 */
const AUTO = ':not([data-theme="light"])';
/** 配色を暗に固定したときの条件 */
const FORCED = '[data-theme="dark"]';
const NAME = '(--dark)';
/** media の条件に --dark の名前があるか（--dark-mode などのほかの名前は含めない） */
const HAS_NAME = /\(\s*--dark\s*\)/;

/** セレクタ 1 つに :root の条件を足す */
export function withRoot(selector: string, cond: string): string {
  const s = selector.trim();
  return /^:root(?![\w-])/.test(s) ? `:root${cond}${s.slice(5)}` : `:root${cond} ${s}`;
}

function expand(at: AtRule): void {
  for (let p: Node | undefined = at.parent; p; p = p.parent) {
    if (p.type === 'rule') throw at.error('@media (--dark) は規則の中に入れ子にできません');
  }
  const twins: Rule[] = [];
  at.each((node) => {
    if (node.type === 'comment') return;
    if (node.type !== 'rule') throw node.error('@media (--dark) の中には規則だけを書きます');
    node.each((child) => {
      if (child.type !== 'decl' && child.type !== 'comment') {
        throw child.error('@media (--dark) の中の規則には宣言だけを書きます');
      }
    });
    const selectors = node.selectors;
    for (const s of selectors) {
      // & は親の規則を指し、html は :root の子孫にならない。data-theme は書き換え前の形の残り
      if (/&|^\s*html(?![\w-])|data-theme/.test(s))
        throw node.error(`@media (--dark) の中に「${s.trim()}」は書けません`);
    }
    twins.push(node.clone({ selectors: selectors.map((s) => withRoot(s, FORCED)) }));
    node.selectors = selectors.map((s) => withRoot(s, AUTO));
  });
  at.params = '(prefers-color-scheme:dark)';
  at.after(twins);
}

export const darkTheme: PluginCreator<void> = () => ({
  postcssPlugin: 'dark-theme',
  Once(root) {
    const found: AtRule[] = [];
    root.walkAtRules('media', (at) => {
      if (at.params.trim() === NAME) found.push(at);
      else if (HAS_NAME.test(at.params)) throw at.error(`--dark は「@media ${NAME}」の形だけで使えます`);
    });
    for (const at of found) expand(at);
  },
});
darkTheme.postcss = true;
