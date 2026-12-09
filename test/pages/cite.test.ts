import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASE, ORIGIN } from '../../src/data/redirects';

/* 本文の出典番号（components/Cite.astro・lib/page/cite.ts）と出典の一覧（components/Refs.astro）の対応。全ページを描いて確かめる */
const PAGES = import.meta.glob<{ default: AstroComponentFactory }>('../../src/pages/**/*.astro');
const name = (path: string): string => path.replace('../../src/pages/', '').replace(/\.astro$/, '');

/** 本文から引いていない出典（直すのは別の issue） */
const UNCITED: Record<string, string[]> = {
  handwriting: ['thy-r7'],
  i2c: ['thy-r1'],
  mp3: ['thy-r8'],
  spi: ['thy-r1', 'thy-r2', 'thy-r3', 'thy-r4', 'thy-r5', 'thy-r6', 'thy-r7'],
};
/** 本文の番号に .rf が付いていないページ（直すのは別の issue） */
const NO_RF = ['wire-heating'];

/** ページの名前 → 描いた HTML */
const html = new Map<string, string>();
beforeAll(async () => {
  const container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
  for (const [path, load] of Object.entries(PAGES)) {
    html.set(name(path), await container.renderToString((await load()).default));
  }
});

/** 出典の一覧の項目の id（ページの中の並び順） */
const refIds = (h: string): string[] => [...h.matchAll(/<li id="((?:thy-r|ref-)\d+)">/g)].map((m) => m[1]);
/** 本文から出典を指すリンク（a はリンクの全体、id は指す先、text は番号の文字） */
const cites = (h: string) =>
  [...h.matchAll(/<a\b[^>]*href="#((?:thy-r|ref-)\d+)"[^>]*>([^<]*)<\/a>/g)].map((m) => ({
    a: m[0],
    id: m[1],
    text: m[2],
  }));
const pagesWithRefs = () => [...html].filter(([, h]) => refIds(h).length > 0);

describe('出典の番号と一覧', () => {
  it('出典の一覧のあるページを描けている', () => {
    expect(pagesWithRefs().length).toBeGreaterThan(90);
  });

  it('一覧の id は 1 から並び順に振られ、重ならない', () => {
    for (const [page, h] of pagesWithRefs()) {
      const ids = refIds(h);
      const pre = ids[0].replace(/\d+$/, '');
      expect(ids, page).toEqual(ids.map((_, i) => `${pre}${i + 1}`));
    }
  });

  it('本文の番号はどれも一覧の項目を 1 つだけ指し、番号の文字は id の番号と同じ', () => {
    for (const [page, h] of html) {
      const ids = refIds(h);
      for (const c of cites(h)) {
        expect(
          ids.filter((id) => id === c.id),
          `${page}: ${c.a}`,
        ).toHaveLength(1);
        expect(c.text, `${page}: ${c.a}`).toBe(`[${c.id.match(/\d+$/)?.[0]}]`);
      }
    }
  });

  it('本文の番号は .rf のリンク', () => {
    const bad = [...html].filter(([, h]) => cites(h).some((c) => !c.a.startsWith('<a class="rf" '))).map(([p]) => p);
    expect(bad).toEqual(NO_RF);
  });

  it('一覧の項目はどれも本文から引いている（前からある例外を除く）', () => {
    const uncited = Object.fromEntries(
      pagesWithRefs()
        .map(([page, h]) => {
          const used = new Set(cites(h).map((c) => c.id));
          return [page, refIds(h).filter((id) => !used.has(id))] as const;
        })
        .filter(([, ids]) => ids.length > 0),
    );
    expect(uncited).toEqual(UNCITED);
  });
});

describe('章立てのページの出典の枠', () => {
  it.each(['z-transform', 'laplace'])('%s: 章の外、ナビゲーションのあとにあり、開閉できる', (page) => {
    const h = html.get(page) ?? '';
    const at = h.indexOf('<section class="pnl crefs"');
    expect(at).toBeGreaterThan(0);
    expect(h.indexOf('</section>', h.lastIndexOf('<section class="ch"'))).toBeLessThan(at);
    expect(h.indexOf('</nav>', h.indexOf('<nav class="qnav"'))).toBeLessThan(at);
    expect(h.slice(at)).toMatch(
      /^<section [^>]*data-fold="hd-refs"[^>]*>.*?class="fold" id="hd-refs" aria-expanded="true"/,
    );
  });
});
