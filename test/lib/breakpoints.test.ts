import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BREAKPOINTS, widthQuery } from '../../src/lib/ui/breakpoints';

/* 画面の幅の境目の表と、JS が条件を直接書かない決まりの試験（design/site.md の「画面の幅」） */

/** 1 行の中で閉じる文字列。引用符の種類を対にして取り出す */
const STRING = /(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g;
/** 幅の条件。(min-width:…)・(max-width:…) と、(width<=…)・(600px<=width) の形 */
const WIDTH = /\(\s*(?:(?:min|max)-width\s*:|width\s*[<>=]|[\d.]+[a-z]*\s*[<>]=?\s*width\b)/;

/** 直接書いてよいファイルと、その文字列 */
const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  /* 画面の幅の境目ではなく、必ず当てはまる条件として配色の切り替えに使う */
  'tools/svg-theme-checker/view.ts': ["'(min-width:0px)'", "'(not (min-width:0px))'"],
};

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
/** 表そのもの */
const TABLE_FILE = 'lib/ui/breakpoints.ts';

/** code の文字列のうち、幅の条件を直接書いたもの */
const found = (code: string): string[] => (code.match(STRING) ?? []).filter((s) => WIDTH.test(s));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('表', () => {
  it('名前は -- で始まり、条件は 1 つの (min-width) か (max-width) の形', () => {
    for (const [name, value] of Object.entries(BREAKPOINTS)) {
      expect(name).toMatch(/^--[a-z0-9-]+$/);
      expect(value).toMatch(/^\((min|max)-width:\d+(\.\d+)?px\)$/);
    }
  });

  it('同じ条件に 2 つの名前を付けない', () => {
    const values = Object.values(BREAKPOINTS);
    expect(new Set(values).size).toBe(values.length);
  });

  it('--min-N と --max-N の名前の数は、条件の px と合う', () => {
    for (const [name, value] of Object.entries(BREAKPOINTS)) {
      const m = /^--(min|max)-(\d+)$/.exec(name);
      if (m) expect(value).toBe(`(${m[1]}-width:${m[2]}px)`);
    }
  });
});

describe('widthQuery', () => {
  it('名前の条件で matchMedia を呼ぶ', () => {
    const mm = vi.fn((q: string) => ({ media: q }));
    vi.stubGlobal('matchMedia', mm);
    expect(widthQuery('--max-620').media).toBe(BREAKPOINTS['--max-620']);
    expect(mm).toHaveBeenCalledWith('(max-width:620px)');
  });
});

describe('幅の条件は名前で書く', () => {
  it('直接書いた条件を見つける', () => {
    expect(found("matchMedia('(max-width:620px)')")).toHaveLength(1);
    expect(found('window.matchMedia("(min-width: 1000px)")')).toHaveLength(1);
    expect(found('const Q = `(width <= 620px)`;')).toHaveLength(1);
    expect(found("matchMedia('(400px<=width<=700px)')")).toHaveLength(1);
    expect(found("matchMedia('(hover: hover) and (min-width:900px)')")).toHaveLength(1);
  });

  it('幅の境目でないものは見つけない', () => {
    expect(found("widthQuery('--max-620')")).toEqual([]);
    expect(found("matchMedia('(pointer: coarse)')")).toEqual([]);
    expect(found("if (kind === 'a' && (width > 0)) cls = 'b';")).toEqual([]);
    expect(found('\'<svg style="max-width:10px">\'')).toEqual([]);
  });

  it('src/ の TypeScript と Astro に、幅の条件を直接書かない', () => {
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .map((f) => f.replaceAll('\\', '/'))
      .filter((f) => /\.(ts|astro)$/.test(f) && f !== TABLE_FILE);
    expect(files.length).toBeGreaterThan(100);
    const bad = files.flatMap((f) =>
      found(readFileSync(SRC + f, 'utf8'))
        .filter((s) => !ALLOWED[f]?.includes(s))
        .map((s) => `src/${f}: ${s}（@lib/ui/breakpoints の widthQuery を使う）`),
    );
    expect(bad).toEqual([]);
  });

  it('直接書かなくなった文字列を、許可の一覧に残さない', () => {
    for (const [f, allowed] of Object.entries(ALLOWED)) expect(found(readFileSync(SRC + f, 'utf8'))).toEqual(allowed);
  });
});
