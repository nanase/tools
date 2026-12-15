/**
 * ページの CSS（src/tools/<id>/ の下の CSS）を、そのページの main（data-tool="<id>"）の中だけに効かせる PostCSS のプラグイン
 * （astro.config.ts の vite.css.postcss.plugins に入れる）。ソースはそのままにし、ビルドで各セレクタの頭に範囲を足す。
 *
 *   .x .y{a:b}                         → :where([data-tool="<id>"]) .x .y{a:b}
 *   :root:not([data-theme="dark"]) .x  → :root:not([data-theme="dark"]) :where([data-tool="<id>"]) .x
 *   :root{--a:1}・html:has(#x){…}       → そのまま
 *
 * - :where() で包むので詳細度は変わらない。変わるのは main の外（ヘッダ・メニュー・フッタ・body に足す吹き出し）に当たらなくなることだけ
 *   - main の中の共通の部品とページの CSS の衝突は防がない。それはクラス名の接頭辞と、衝突のテストで防ぐ
 * - 頭から続く :root・html・body の複合セレクタは残し、その後ろに範囲を差し込む。配色の条件（darkTheme が足す :root[data-theme] など）を保つため
 *   - その複合だけのセレクタ（変数の定義など）は、ルート要素や body そのものへの規則なので包まない
 *   - その中へ規則を入れ子にすると包めないので、ビルドを止める
 *   - その複合の直後に子・兄弟の結合子（> + ~）が続く形は、範囲を差し込めないのでビルドを止める
 * - 範囲の要素そのもの（main）を指す形と、[data-theme] の条件を :root の外に書いた形は、包むと当たらなくなるのでビルドを止める
 * - 規則ごとに、元のファイルで判定する。@import で読み込んだ共通の CSS は包まない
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
    .match(/\/src\/tools\/([^/]+)\/(?:[^/]+\/)*[^/]+\.css$/);
  return m ? m[1] : null;
}

/** 範囲の外にある祖先（ルート要素と body）の複合セレクタか */
const OUTER = /^(?::root|html|body)(?![\w-])/i;
/** CSS のエスケープ（\ の後ろの 16 進と空白 1 つ、またはほかの 1 文字） */
const ESCAPED = /^\\(?:[0-9a-fA-F]{1,6}(?:\r\n|[ \t\n\r\f])?|[\s\S])/;

/** セレクタを外側の複合セレクタに分ける。start は各複合の始まりの位置、comb はその前の結合子（先頭は ''） */
function compounds(s: string): { text: string; start: number; comb: string }[] {
  const out: { text: string; start: number; comb: string }[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  let comb = '';
  let i = 0;
  const close = (end: number): void => {
    if (end > start) out.push({ text: s.slice(start, end), start, comb });
  };
  while (i < s.length) {
    const ch = s[i];
    if (ch === '\\') {
      i += s.slice(i).match(ESCAPED)?.[0].length ?? 1;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (depth === 0 && /[\s>+~]/.test(ch)) {
      close(i);
      let j = i;
      while (j < s.length && /[\s>+~]/.test(s[j])) j++;
      comb = s.slice(i, j).trim() || ' ';
      start = j;
      i = j;
      continue;
    }
    i++;
  }
  close(s.length);
  return out;
}

/** 引用符の中を除いた複合セレクタが、data-theme の属性の条件を持つか */
const hasTheme = (compound: string): boolean =>
  /\[\s*data-theme\s*(?:[~|^$*]?=|\])/i.test(compound.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""'));

/** セレクタ 1 つに範囲を足す。範囲を足さないセレクタ（ルート要素と body への規則）はそのまま返す */
export function scopeSelector(selector: string, id: string, rule?: Rule): string {
  const fail = (msg: string): never => {
    throw rule ? rule.error(msg) : new Error(msg);
  };
  const s = selector.trim();
  const parts = compounds(s);
  let i = 0;
  while (i < parts.length && OUTER.test(parts[i].text)) {
    const next = parts[i + 1];
    if (!next) return s;
    if (next.comb !== ' ')
      fail(`「${s}」は ${parts[i].text} の直後に結合子「${next.comb}」があり、範囲を差し込めません`);
    i++;
  }
  if (/^main(?![\w-])/i.test(parts[i].text)) fail(`「${s}」は範囲の要素（main）そのものを指すので、包むと当たりません`);
  if (parts.slice(i).some((p) => hasTheme(p.text)))
    fail(`「${s}」は配色の条件を :root[data-theme…] の形で頭に書きます`);
  return `${s.slice(0, parts[i].start)}:where([data-tool="${id}"]) ${s.slice(parts[i].start)}`;
}

export const toolScope: PluginCreator<void> = () => ({
  postcssPlugin: 'tool-scope',
  OnceExit(root) {
    root.walkRules((rule) => {
      const id = toolOf(rule.source?.input.file ?? root.source?.input.file);
      if (!id) return;
      for (let p = rule.parent; p && p.type !== 'root'; p = p.parent) {
        if (p.type === 'rule') return;
        if (p.type === 'atrule' && /keyframes$/i.test((p as { name: string }).name)) return;
      }
      const scoped = rule.selectors.map((s) => scopeSelector(s, id, rule));
      if (
        scoped.some((s, k) => s === rule.selectors[k].trim()) &&
        rule.some((n) => n.type === 'rule' || n.type === 'atrule')
      )
        throw rule.error(`「${rule.selector}」はルート要素や body への規則なので、中に規則を入れ子にできません`);
      rule.selectors = scoped;
    });
  },
});
toolScope.postcss = true;
