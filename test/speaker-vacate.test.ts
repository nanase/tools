/** スピーカ: 音の高さを使わない間、行の中の部品を残さず隠す */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSrc } from './helpers/css';

const hide = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/ui/bubble', () => ({ hide }));

import { vacate } from '../src/tools/speaker/vacate';

afterEach(() => {
  hide.mockClear();
  vi.unstubAllGlobals();
});

/** 行と、いま選ばれている要素。inside はその要素が行の中にあるか */
function page(inside: boolean) {
  const log: string[] = [],
    at = { blur: () => log.push(`blur ${row.inert}`) },
    row = { inert: false, contains: (e: unknown) => inside && e === at };
  vi.stubGlobal('document', { activeElement: at });
  return { row, log, el: row as unknown as HTMLElement };
}

describe('音の高さの行を隠す', () => {
  it('編集中の入力欄は、行を隠す前に閉じて値を決める', () => {
    const { row, log, el } = page(true);
    vacate(el, true);
    expect(log).toEqual(['blur false']);
    expect(row.inert).toBe(true);
  });
  it('ほかの場所の操作は途切れさせない', () => {
    const { log, el } = page(false);
    vacate(el, true);
    expect(log).toEqual([]);
  });
  it('吹き出しは隠すときに 1 度だけ閉じ、毎コマ呼んでもほかの吹き出しを消さない', () => {
    const { row, el } = page(false);
    vacate(el, false);
    expect(hide).not.toHaveBeenCalled();
    vacate(el, true);
    vacate(el, true);
    expect(hide).toHaveBeenCalledTimes(1);
    vacate(el, false);
    expect(row.inert).toBe(false);
    expect(hide).toHaveBeenCalledTimes(1);
  });
  it('行の中の部品も隠す。共通の CSS がリセットボタンと印を見せる指定より強い', () => {
    const rule = readSrc('tools/speaker/style.css')
      .match(/([^{}]+)\{visibility:hidden\}/g)
      ?.join('');
    expect(rule).toContain('#spk-pitch[inert] *');
    /* 値を変えた行の部品を見せる指定。ID も !important もなければ、ID のある上の指定が勝つ */
    const shown = [...readSrc('styles/site.css').matchAll(/([^{}]+)\{([^{}]*visibility:visible[^{}]*)\}/g)];
    expect(shown.some((m) => m[1].includes('.rrst'))).toBe(true);
    for (const [, sel, body] of shown) {
      expect(sel).not.toContain('#');
      expect(body).not.toMatch(/visibility:visible\s*!important/);
    }
  });
});
