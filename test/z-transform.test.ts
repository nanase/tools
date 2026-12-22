import { describe, expect, it } from 'vitest';
import { ART } from '../src/data/card-art';
import { chaptersHtml, REFS } from '../src/tools/z-transform/chapters';

const html = chaptersHtml();
const ids = [...html.matchAll(/<section class="ch" id="(q\d)">/g)].map((m) => m[1]);
/** 章ごとの HTML（次の章の手前まで） */
const chapter = (id: string): string => {
  const i = html.indexOf(`<section class="ch" id="${id}">`);
  return html.slice(i, html.indexOf('</section>', i));
};

describe('章', () => {
  it('問い 1〜8 が順に並ぶ', () => {
    expect(ids).toEqual(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8']);
    ids.forEach((id, i) => {
      expect(chapter(id)).toContain(`問い ${i + 1}</span>`);
    });
  });

  it('どの章にも部の小見出し・式・まとめがある', () => {
    for (const id of ids) {
      const c = chapter(id);
      expect(c, id).toContain('class="eyebrow"');
      expect(c, id).toContain('<math');
      expect(c, id).toContain('class="take"');
      expect(c, id).toContain(`class="live" id="${id}t"`);
    }
  });

  it('本文の文は「です・ます」調', () => {
    const prose = [...html.matchAll(/<(?:p class="take"|span class="zn")>([\s\S]*?)<\/(?:p|span)>/g)].map((m) =>
      m[1].replace(/<a class="rf"[^>]*>\[\d+\]<\/a>/g, '').replace(/<[^>]+>/g, ''),
    );
    expect(prose).toHaveLength(16);
    for (const s of prose) expect(s, s).toMatch(/(です|ます|ません|ました)。$/);
  });

  it('式は括弧を伸ばさず、式の間の空きで分けている', () => {
    expect(html).not.toMatch(/<mo>[()[\]|]<\/mo>/);
    expect(html).not.toMatch(/<mspace width="(1\.2em|1\.4em|1em)"\/>/);
  });
});

describe('問いのナビゲーション', () => {
  it('一覧に 8 問のリンクと表示の切り替えがある', () => {
    const nav = html.slice(html.indexOf('<nav class="qnav"'));
    expect([...nav.matchAll(/data-q="(q\d)"/g)].map((m) => m[1])).toEqual(ids);
    expect(nav).toContain('data-view="one"');
    expect(nav).toContain('data-view="all"');
    expect(nav).toContain('aria-live="polite"');
  });
});

describe('カードの図柄', () => {
  /** つないだ矢印の数（矢印の先の三角形の数） */
  const arrows = (t: number): number =>
    (
      ART.zt(t)
        .match(/<path class="fa" d="([^"]*)"/)?.[1]
        .match(/Z/g) ?? []
    ).length;

  it('止まっているときは矢印をつなぎ終えた絵', () => {
    expect(arrows(0)).toBe(10);
  });

  it('動かすと 1 本からつなぎ直す', () => {
    expect(arrows(0.7)).toBe(1);
    expect(arrows(2)).toBeGreaterThan(arrows(1));
    expect(arrows(4.5)).toBe(10);
  });
});

describe('出典', () => {
  /* 一覧はページが Panel と Refs で描く。一覧の位置と開閉、番号と id の対応は test/pages/cite.test.ts */
  const cited = [...new Set([...html.matchAll(/class="rf" href="#ref-(\d+)"/g)].map((m) => Number(m[1])))].sort(
    (a, b) => a - b,
  );

  it('本文の番号はどれも一覧にあり、一覧の項目はどれも本文で使う', () => {
    expect(cited.length).toBeGreaterThan(0);
    expect(cited).toEqual(REFS.map((_, i) => i + 1));
  });
});
