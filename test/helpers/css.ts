import { readFileSync } from 'node:fs';

/** src/ の下のファイルの中身 */
export const readSrc = (p: string): string => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');

/** `<head>{<本体>}` の本体（head は `@container (max-width:347.98px)` のような規則の頭）。入れ子の {} を数えて切り出す。なければ null */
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
