import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REDIRECTS } from '../../src/data/redirects';
import { GROUPS, grouped, toolsIn } from '../../src/data/tool-groups';
import { CATS, keys, TOOLS, type ToolId } from '../../src/data/tools';
import { RELATED_MAX } from '../../src/lib/page/related';
import { foldKey } from '../../src/lib/ui/dom';

describe('カードの説明', () => {
  /** 半角を 0.5 字に数える（カードでの幅に近づける） */
  const width = (s: string) => [...s].reduce((n, c) => n + (c.charCodeAt(0) < 0x100 ? 0.5 : 1), 0);

  it('どのツールも 34 字以内で句読点を含まない', () => {
    for (const t of TOOLS) {
      expect(width(t.d), `${t.id}: ${t.d}`).toBeLessThanOrEqual(34);
      expect(t.d, t.id).not.toMatch(/[、。]/);
    }
  });
});

describe('絞り込み', () => {
  const hit = (id: string, q: string) => TOOLS.some((t) => t.id === id && keys(t).includes(foldKey(q)));

  it('語末の長音の有無で外れない', () => {
    expect(hit('vvvf', 'モーター音')).toBe(true);
    expect(hit('vvvf', 'モータ音')).toBe(true);
    expect(hit('biquad', 'フィルター')).toBe(true);
    expect(hit('guitar', 'ギタ')).toBe(true);
  });
});

describe('ページ', () => {
  const pages = readdirSync(new URL('../../src/pages/', import.meta.url))
    .filter((f) => f.endsWith('.astro') && f !== 'index.astro')
    .map((f) => f.slice(0, -'.astro'.length));

  it('id は重ならない', () => {
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(TOOLS.length);
  });

  it('どのツールにもページがある', () => {
    for (const t of TOOLS) expect(pages, t.id).toContain(t.id);
  });

  it('どのページ（トップを除く）もツールにある', () => {
    const ids = new Set<string>(TOOLS.map((t) => t.id));
    for (const p of pages) expect(ids.has(p), p).toBe(true);
  });

  it('旧 URL の転送先はツールのページ', () => {
    const ids = new Set<string>(TOOLS.map((t) => t.id));
    for (const { from, to } of REDIRECTS) expect(ids.has(to.slice(0, -1)), from).toBe(true);
  });
});

describe('関連ツール', () => {
  const ids = new Set(TOOLS.map((t) => t.id));

  it('どのツールにも、ほかの公開中のツールが 4 件ある', () => {
    for (const t of TOOLS) {
      expect(t.r, t.id).toHaveLength(RELATED_MAX);
      expect(new Set(t.r).size, t.id).toBe(t.r.length);
      for (const id of t.r) {
        expect(ids.has(id), `${t.id} → ${id}`).toBe(true);
        expect(id, t.id).not.toBe(t.id);
      }
    }
  });

  it('ピアノのアクションの先頭はピアノ', () => {
    expect(TOOLS.find((t) => t.id === 'piano-action')?.r[0]).toBe('piano');
  });

  /** ほかのツールの r に入っている数 */
  const inbound = (id: ToolId) => TOOLS.filter((t) => t.r.includes(id)).length;

  it('どのツールもほかの 2 件以上から関連される', () => {
    for (const t of TOOLS) expect(inbound(t.id), t.id).toBeGreaterThanOrEqual(2);
  });

  it('どのツールも関連される数は 8 件まで', () => {
    for (const t of TOOLS) expect(inbound(t.id), t.id).toBeLessThanOrEqual(8);
  });

  it('4 件のうち 1 件以上はほかのカテゴリ', () => {
    const cat = new Map(TOOLS.map((t) => [t.id, t.c]));
    for (const t of TOOLS)
      expect(
        t.r.some((id) => cat.get(id) !== t.c),
        t.id,
      ).toBe(true);
  });
});

describe('カテゴリ', () => {
  it('楽器を指定されたカテゴリに分ける', () => {
    const primary = (c: string) =>
      TOOLS.filter((t) => t.c === c)
        .map((t) => t.id)
        .sort();
    expect(primary('弦楽器・管楽器')).toEqual(
      ['guitar', 'electric-guitar', 'violin', 'trumpet', 'recorder', 'music-siren'].sort(),
    );
    expect(primary('鍵盤楽器・打楽器')).toEqual(
      ['piano', 'piano-action', 'organ', 'music-box', 'xylophone', 'tubular-bells'].sort(),
    );
    expect(TOOLS.find((t) => t.id === 'theremin')?.c).toBe('電子音楽');
    const i = CATS.indexOf('弦楽器・管楽器');
    expect(CATS[i + 1]).toBe('鍵盤楽器・打楽器');
  });
  it('どのツールのカテゴリも CATS にある', () => {
    for (const t of TOOLS) expect(CATS, t.id).toContain(t.c);
  });

  it('カテゴリの名前は重ならない', () => {
    expect(new Set(CATS).size).toBe(CATS.length);
  });

  it('空のカテゴリはない', () => {
    for (const c of CATS)
      expect(
        TOOLS.some((t) => t.c === c),
        c,
      ).toBe(true);
  });
});

describe('副のカテゴリ', () => {
  it('CATS にあり、主と重ならず、2 つまでで、同じものを 2 回書かない', () => {
    for (const t of TOOLS) {
      if (!t.s) continue;
      expect([1, 2], t.id).toContain(t.s.length);
      expect(new Set([t.c, ...t.s]).size, t.id).toBe(t.s.length + 1);
      for (const c of t.s) expect(CATS, t.id).toContain(c);
    }
  });

  it('検索は副のカテゴリの名前でも当たる', () => {
    const abs = TOOLS.find((t) => t.id === 'abs');
    expect(abs?.s).toContain('機械');
    expect(abs && keys(abs)).toContain('機械');
  });

  it('カテゴリには主のツール、副のツールの順に並べる', () => {
    for (const c of CATS) {
      const list = toolsIn(TOOLS, c);
      const first = list.findIndex((t) => t.c !== c);
      const main = first < 0 ? list : list.slice(0, first);
      expect(
        main.map((t) => t.id),
        c,
      ).toEqual(TOOLS.filter((t) => t.c === c).map((t) => t.id));
      for (const t of list.slice(main.length)) expect(t.s, `${c} ${t.id}`).toContain(c);
    }
  });
});

describe('大分類', () => {
  it('すべてのカテゴリが 1 度ずつ、CATS と同じ順に入る', () => {
    expect(GROUPS.flatMap((g) => g.cats)).toEqual([...CATS]);
  });

  it('どのツールも、主と副のカテゴリの数だけ並ぶ', () => {
    const ids = grouped(CATS, TOOLS).flatMap((g) => g.cats.flatMap((c) => c.tools.map((t) => t.id)));
    for (const t of TOOLS) expect(ids.filter((id) => id === t.id).length, t.id).toBe(1 + (t.s?.length ?? 0));
  });
});
