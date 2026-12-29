/** 入力欄の塗り（lib/ui/param-band.ts）: 塗りがどこから始まっても、欄の全体と同じ位置に色が来ること */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { paintBand } from '../../src/lib/ui/param-band';
import { fillOf, keyOf, posOf, valueList } from '../../src/lib/ui/param-core';
import type { ParamDef } from '../../src/lib/ui/param-def';
import { REGS } from '../../src/tools/piano-action/params';

const element = () => ({
  className: '',
  style: { setProperty: () => undefined } as Record<string, unknown>,
  classList: { add: () => undefined },
  setAttribute: () => undefined,
});

beforeEach(() => {
  vi.stubGlobal('document', { createElement: element });
  return () => vi.unstubAllGlobals();
});

/** 行 d の値が v のときに塗り、塗りの要素の指定を返す */
function paint(d: ParamDef, v: number): Record<string, string> {
  const L = valueList(d, 24),
    p = fillOf(d, L, v),
    fill = { style: { left: `${p.from * 100}%`, width: `${(p.to - p.from) * 100}%` } as Record<string, string> },
    sc = { ...element(), appendChild: () => undefined, querySelector: (q: string) => (q === '.sc-f' ? fill : null) };
  paintBand(
    sc as unknown as HTMLElement,
    L.map((_, i) => `c${i}`),
    L.map((x) => posOf(L, keyOf(d, L), x)),
  );
  return fill.style;
}

/** 塗りの背景が欄の上で占める範囲 [左端, 右端]（%）。background-position の % は、要素と背景の幅の差に対する割合 */
function span(s: Record<string, string>): [number, number] {
  const x = Number.parseFloat(s.left),
    w = Number.parseFloat(s.width),
    size = (w * Number.parseFloat(s.backgroundSize)) / 100,
    from = x + ((w - size) * Number.parseFloat(s.backgroundPosition || '0')) / 100;
  return [from, from + size];
}

describe('入力欄の塗りの色の位置', () => {
  const by = (k: string): ParamDef => {
    const d = REGS.find((r) => r.k === k);
    if (!d) throw new Error(k);
    return d;
  };

  it('0 をまたぐ欄では、0 から塗っても色の位置が欄の全体とそろう', () => {
    const d = by('letoff');
    let mid = 0;
    for (const v of valueList(d, 24)) {
      const s = paint(d, v);
      if (Number.parseFloat(s.width) <= 0.5) continue;
      if (Number.parseFloat(s.left) > 0) mid++;
      const [a, b] = span(s);
      expect(a, `${v}`).toBeCloseTo(0, 6);
      expect(b, `${v}`).toBeCloseTo(100, 6);
    }
    /* 途中から始まる塗りを確かめている */
    expect(mid).toBeGreaterThan(5);
  });

  it('左端から塗る欄では、背景の位置を指定しない', () => {
    const d = by('spring');
    for (const v of valueList(d, 24).slice(1)) {
      const s = paint(d, v);
      expect(s.backgroundPosition || '', `${v}`).toBe('');
      expect(span(s)[1], `${v}`).toBeCloseTo(100, 6);
    }
  });
});
