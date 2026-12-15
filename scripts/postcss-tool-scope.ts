/**
 * ページの CSS（src/tools/<id>/ の CSS）を、そのページの main（data-tool="<id>"）の中だけに効かせる PostCSS のプラグイン
 * （astro.config.ts の vite.css.postcss.plugins に入れる）。ソースはそのままにし、ビルドで各セレクタの頭に範囲を足す。
 *
 *   .x .y{a:b}                         → :where([data-tool="<id>"]) .x .y{a:b}
 *   :root:not([data-theme="dark"]) .x  → :root:not([data-theme="dark"]) :where([data-tool="<id>"]) .x
 *   :root{--a:1}・html:has(#x){…}       → そのまま
 *
 * - :where() で包むので詳細度は変わらない。変わるのは main の外（ヘッダ・メニュー・フッタ・body に足す吹き出し）に当たらなくなることだけ
 *   - main の中の共通の部品とページの CSS の衝突は防がない。それはクラス名の接頭辞と、衝突のテストで防ぐ
 * - 頭の複合セレクタが :root・html・body なら、その後ろに範囲を差し込む。配色の条件（darkTheme が足す :root[data-theme] など）を保つため
 *   - その複合だけのセレクタ（変数の定義など）は、ルート要素そのものへの規則なので包まない
 *   - その複合の直後に子・兄弟の結合子（> + ~）が続く形は、範囲を差し込めないのでビルドを止める
 * - 頭に [data-theme] を書いた形は、範囲を差し込むと html に当たらなくなるのでビルドを止める。:root[data-theme…] と書く
 * - @keyframes の中は触らない。規則の中に入れ子にした規則は、親が包まれるので触らない
 * - 実行時に入れる <style> は PostCSS を通らないので包まれない
 *
 * darkTheme が :root の条件を足した後に包むため、OnceExit で書き換える。
 */
import type { PluginCreator, Rule } from 'postcss';

/** ページの CSS のパスから、そのページの id を取る。ページの CSS でなければ null */
export function toolOf(file: string | undefined): string | null {
  const m = file
    ?.replaceAll('\\', '/')
    .replace(/\?.*$/, '')
    .match(/\/src\/tools\/([^/]+)\/[^/]+\.css$/);
  return m ? m[1] : null;
}

/** 範囲の外にある祖先（ルート要素と body）の複合セレクタか */
const OUTER = /^(?::root|html|body)(?![\w-])/i;

/** セレクタの頭の複合セレクタの長さ。括弧・属性・引用符の中とエスケープは、結合子として読まない */
function headLength(s: string): number {
  let depth = 0;
  let quote = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') i++;
    else if (quote) {
      if (ch === quote) quote = '';
    } else if (depth > 0 && (ch === '"' || ch === "'")) quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (depth === 0 && /[\s>+~]/.test(ch)) return i;
  }
  return s.length;
}

/** セレクタ 1 つに範囲を足す */
export function scopeSelector(selector: string, id: string, rule?: Rule): string {
  const fail = (msg: string): never => {
    throw rule ? rule.error(msg) : new Error(msg);
  };
  const scope = `:where([data-tool="${id}"])`;
  const s = selector.trim();
  const n = headLength(s);
  const head = s.slice(0, n);
  if (OUTER.test(head)) {
    const rest = s.slice(n).trimStart();
    if (!rest) return s;
    if (/^[>+~]/.test(rest)) fail(`「${s}」は ${head} の直後に結合子があり、範囲を差し込めません`);
    return `${head} ${scope} ${rest}`;
  }
  if (/\[\s*data-theme/.test(head)) fail(`「${s}」は配色の条件を :root[data-theme…] の形で書きます`);
  return `${scope} ${s}`;
}

export const toolScope: PluginCreator<void> = () => ({
  postcssPlugin: 'tool-scope',
  OnceExit(root) {
    const id = toolOf(root.source?.input.file);
    if (!id) return;
    root.walkRules((rule) => {
      for (let p = rule.parent; p && p.type !== 'root'; p = p.parent) {
        if (p.type === 'rule') return;
        if (p.type === 'atrule' && /keyframes$/i.test((p as { name: string }).name)) return;
      }
      rule.selectors = rule.selectors.map((s) => scopeSelector(s, id, rule));
    });
  },
});
toolScope.postcss = true;
