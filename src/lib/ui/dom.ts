/** 要素を 1 つ取る。ビルド時に出した HTML にあるはずの要素なので、ないときは例外にする */
export function $<T extends Element = HTMLElement>(s: string, r: ParentNode = document): T {
  const el = r.querySelector<T>(s);
  if (!el) throw new Error(`element not found: ${s}`);
  return el;
}
export const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document): T[] => [
  ...r.querySelectorAll<T>(s),
];

/** 要素の文字列を s にする。今と同じなら書かない。to はセレクタ（見つからなければ $ と同じく例外）か要素で、null には何もしない */
export function setText(to: string | Node | null, s: string): void {
  const el = typeof to === 'string' ? $(to) : to;
  if (el && el.textContent !== s) el.textContent = s;
}
/** setText の HTML 版 */
export function setHtml(to: string | Element | null, s: string): void {
  const el = typeof to === 'string' ? $(to) : to;
  if (el && el.innerHTML !== s) el.innerHTML = s;
}
/** setText と違い、今と同じでも毎回書く */
export function writeText(to: string | Node | null, s: string): void {
  const el = typeof to === 'string' ? $(to) : to;
  if (el) el.textContent = s;
}
/** writeText の HTML 版 */
export function writeHtml(to: string | Element | null, s: string): void {
  const el = typeof to === 'string' ? $(to) : to;
  if (el) el.innerHTML = s;
}

/** SVG の名前空間 */
export const SVG_NS = 'http://www.w3.org/2000/svg';
/** SVG の要素を作る。attrs の属性を付け、text があれば文字列にし、parent があればその末尾へ足す */
export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>,
  parent?: Element | null,
  text?: string,
): SVGElementTagNameMap[K];
export function svgEl<T extends SVGElement = SVGElement>(
  tag: string,
  attrs?: Record<string, string | number>,
  parent?: Element | null,
  text?: string,
): T;
export function svgEl(
  tag: string,
  attrs: Record<string, string | number> = {},
  parent?: Element | null,
  text?: string,
): SVGElement {
  const e = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  if (text != null) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export const norm = (s: string): string => s.normalize('NFKC').toLowerCase();
/** ツールの絞り込みで比べる形。「モーター」と「モータ」のように長音の有無が違っても当たるよう「ー」を除く */
export const foldKey = (s: string): string => norm(s).replace(/ー/g, '');

/** HTML に埋め込む文字列のエスケープ */
export const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
