/** 編集欄の式の HTML。押せる部品は data-id、部品のまとまりは data-g に式の id を持つ */
import { type E, kids } from './expr';
import { logish, numT, say } from './render';

/** 数字を入力している部品と、その文字 */
interface Typing {
  id: number;
  s: string;
}
const par = (h: string): string => `<span class="bo-par">(</span>${h}<span class="bo-par">)</span>`;
const RADICAL =
  '<svg viewBox="0 0 14 40" preserveAspectRatio="none" aria-hidden="true"><path d="M1 24l3-2 4 15L13 1"/></svg>';

export function lineHtml(root: E, pick: number, typing: Typing | null): string {
  const part = (e: E, h: string, c = ''): string =>
    `<span class="bo-p${c}" data-id="${e.id}" role="button" tabindex="0" aria-label="${say(e)}" aria-pressed="${e.id === pick}">${h}</span>`;
  const op = (e: E, h: string, c = ''): string => part(e, h, ` bo-op${c}`);
  const sum = (e: E): boolean => e.t === 'add' || e.t === 'mul' || e.t === 'div';
  /** 条件に合えば括弧で囲む */
  const wrap = (e: E, on: boolean): string => (on ? par(draw(e)) : draw(e));
  const body = (e: E): string => {
    switch (e.t) {
      case 'hole':
      case 'n':
      case 'num':
        return '';
      case 'add':
        return e.a.map(draw).join('<span class="bo-plus">+</span>');
      case 'mul':
        return e.a.map((c) => wrap(c, c.t === 'add' || c.t === 'div')).join('');
      case 'pow': {
        const x = `<span class="bo-x">${draw(e.e)}</span>`;
        if (e.b.t === 'log')
          return `<span class="bo-g" data-g="${e.b.id}">${op(e.b, 'log')}${x}${wrap(e.b.x, sum(e.b.x))}</span>`;
        return wrap(e.b, kids(e.b).length > 0) + x;
      }
      case 'log':
        return op(e, 'log') + wrap(e.x, sum(e.x));
      case 'logb':
        return `${op(e, 'log')}<span class="bo-b">${draw(e.b)}</span>${wrap(e.x, sum(e.x))}`;
      case 'lstar':
        return op(e, 'log<span class="bo-ast">*</span>') + wrap(e.x, sum(e.x));
      case 'alpha':
        return op(e, '𝛼') + par(draw(e.x));
      case 'div':
        return wrap(e.p, e.p.t === 'add' || logish(e.p)) + op(e, '/') + wrap(e.q, sum(e.q));
      case 'sqrt':
        return `${op(e, RADICAL, ' bo-rad')}<span class="bo-bar">${draw(e.x)}</span>`;
      case 'fact':
        return wrap(e.x, kids(e.x).length > 0) + op(e, '!');
    }
  };
  function draw(e: E): string {
    if (e.t === 'hole')
      return `<span class="bo-h" data-id="${e.id}" role="button" tabindex="0" aria-label="空き" aria-pressed="${e.id === pick}"></span>`;
    if (e.t === 'n') return part(e, '𝑛');
    if (e.t === 'num') return part(e, typing?.id === e.id ? `${typing.s}<i class="bo-car"></i>` : numT(e.v));
    return `<span class="bo-g" data-g="${e.id}">${body(e)}</span>`;
  }
  return `<span class="bo-o">O(</span>${draw(root)}<span class="bo-o">)</span>`;
}
