import { OLD_BASE, ORIGIN } from '../../src/data/site-url';
/** 旧サイトへ置く HTML に公開 URL を埋め込む。 */
export function renderTransfer(template: string): string {
  const escaped = OLD_BASE.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  return template.replace('__TARGET_ORIGIN__', ORIGIN).replace('__OLD_BASE_REGEX__', escaped);
}
