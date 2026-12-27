import { readFileSync } from 'node:fs';

/** src/ の下のファイルの中身 */
export const readSrc = (p: string): string => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');

/** `<head>{<本体>}` の本体（head は `@container (max-width:347.98px)` のような規則の先頭）。入れ子の {} を数えて切り出す。なければ null */
export function cssBlock(css: string, head: string): string | null {
  const at = css.indexOf(`${head}{`);
  if (at < 0) return null;
  let i = css.indexOf('{', at),
    depth = 0;
  const from = i + 1;
  for (; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(from, i);
  }
  return null;
}

/** CSS のエスケープの \ の後ろ。16 進（後ろの空白 1 つまで）か、ほかの 1 文字 */
export const ESCAPED = /^(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?|([\s\S]))/u;

/** CSS の識別子のエスケープ（\6e ・\+）を元の文字に戻す。使えない符号位置は U+FFFD にする */
export function cssUnescape(id: string): string {
  let out = '';
  for (let i = 0; i < id.length; i++) {
    const m = id[i] === '\\' ? id.slice(i + 1).match(ESCAPED) : null;
    if (!m) {
      out += id[i];
      continue;
    }
    i += m[0].length;
    const cp = m[1] ? Number.parseInt(m[1], 16) : -1;
    out += m[2] ?? (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '�' : String.fromCodePoint(cp));
  }
  return out;
}

/** セレクタに出てくるクラス名（エスケープは戻す）。属性・引用符・コメントの中と、エスケープした「.」（#v\.err）は見ない */
export function selectorClasses(selector: string): string[] {
  const out: string[] = [];
  const escapeAt = (at: number): string => `\\${selector.slice(at + 1).match(ESCAPED)?.[0] ?? ''}`;
  let bracket = 0;
  let quote = '';
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (ch === '\\') i += escapeAt(i).length - 1;
    else if (!quote && ch === '/' && selector[i + 1] === '*') {
      const end = selector.indexOf('*/', i + 2);
      i = end < 0 ? selector.length : end + 1;
    } else if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket--;
    else if (ch === '.' && bracket === 0) {
      let raw = '';
      let j = i + 1;
      while (j < selector.length) {
        const c = selector[j];
        const piece = c === '\\' ? escapeAt(j) : /[\w-]|[^\p{ASCII}]/u.test(c) ? c : '';
        if (!piece) break;
        raw += piece;
        j += piece.length;
      }
      if (raw) out.push(cssUnescape(raw));
      i = j - 1;
    }
  }
  return out;
}
