import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CARD_KEYS, SELF_KEYS } from '../../scripts/local-checks-facets';
import Rail from '../../src/components/Rail.astro';
import ToolCard from '../../src/components/ToolCard.astro';
import { ART } from '../../src/data/card-art';
import { BASE, ORIGIN } from '../../src/data/redirects';
import { CATS, TOOLS } from '../../src/data/tools';
import Page from '../../src/pages/timer555.astro';

/*
 * 崩れの検査の範囲（scripts/local-checks-scope.ts）は、一覧（data/tools.ts）を読み手ごとの値だけで数える。
 * ここでは、数えない値が実際の出力に出ないことを、部品とツールのページを描いて確かめる。
 * ページは、ツールのページのレイアウト（ToolLayout）・SiteLayout・関連ツール（RelatedTools）・カード（ToolCard）・上部バー（Rail）を通る。
 * 部品の使い方を変えてここが落ちたら、scripts/local-checks-facets.ts と scripts/local-checks-scope.ts の用途の表も直す
 */

/** 描くページ。r が 4 件あり、関連ツールが r だけで決まる */
const PAGE = 'timer555';

// 一覧とカテゴリを描くたびに入れ替えられるようにする（部品は描くときに TOOLS と CATS を読む）
vi.mock('../../src/data/tools', async (original) => {
  const m = await original<typeof import('../../src/data/tools')>();
  return { ...m, TOOLS: [...m.TOOLS], CATS: [...m.CATS] };
});
type Tool = (typeof TOOLS)[number];
const REAL: Tool[] = [...TOOLS];
const REAL_CATS: string[] = [...CATS];
const setTools = (list: readonly Tool[], cats: readonly string[] = REAL_CATS) => {
  (TOOLS as Tool[]).splice(0, TOOLS.length, ...list);
  (CATS as unknown as string[]).splice(0, CATS.length, ...cats);
};

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
});

const artKeys = Object.keys(ART);
/** ほかの有効な図柄のキー */
const otherArt = (k: string) => artKeys.find((x) => x !== k) as string;

/** ツールの項目の、指定した値だけを別の値にしたもの。ic は別の有効な図柄にする */
const vary = (t: Tool, keys: readonly string[]): Tool => {
  const out: Record<string, unknown> = { ...t };
  for (const k of keys) out[k] = k === 'ic' ? otherArt(t.ic) : Array.isArray(out[k]) ? ['x'] : `${String(out[k])}-別`;
  return out as unknown as Tool;
};

/** メニュー（#menu の要素）を外した HTML。div の入れ子を数えて閉じタグを探す */
function outsideMenu(html: string): string {
  const start = html.indexOf('<div class="menu" id="menu"');
  if (start < 0) throw new Error('#menu がない');
  const tag = /<div\b|<\/div>/g;
  tag.lastIndex = start;
  let depth = 0;
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return html.slice(0, start) + html.slice(tag.lastIndex);
  }
  throw new Error('#menu が閉じていない');
}

/** メニューの、選んだカテゴリと現在のページのマークと、「サイトの設定」を新しいタブで開く指定（配置には影響しない）を外した HTML */
const plainMenu = (html: string): string =>
  html
    .slice(html.indexOf('<div class="menu" id="menu"'))
    .replace(/<span class="led on" aria-hidden="true"[^>]*><\/span>/g, '')
    .replace(
      / (?:aria-current="page"|aria-selected="(?:true|false)"|tabindex="(?:0|-1)"|hidden(?=[ >])|target="_blank" title="新しいタブで開く")/g,
      '',
    );

describe('メニュー（Rail）', () => {
  // メニューだけが変わったとき、崩れの検査はカテゴリごとの代表のページだけを調べる（scripts/local-checks-scope.ts の menuPages）
  it('選んだカテゴリと現在地の印のほかは、どのページでも同じ', async () => {
    const top = await container.renderToString(Rail, { props: {} });
    expect(plainMenu(top).length).toBeGreaterThan(1000);
    for (const t of TOOLS) {
      const html = await container.renderToString(Rail, { props: { current: t.id, page: t.t } });
      expect(html, t.id).toContain('aria-current="page"');
      expect(plainMenu(html) === plainMenu(top), t.id).toBe(true);
    }
  });
});

describe('関連ツールのカード（ToolCard、絞り込みなし）', () => {
  const t = TOOLS.find((x) => x.s) as Tool;
  const others = Object.keys(t).filter((k) => !(CARD_KEYS as readonly string[]).includes(k));

  it('指紋に入れない値（c・k・r・s）を変えても、出力は変わらない', async () => {
    expect(others.sort()).toEqual(['c', 'k', 'r', 's']);
    const a = await container.renderToString(ToolCard, { props: { t } });
    const b = await container.renderToString(ToolCard, { props: { t: vary(t, others) } });
    expect(b).toBe(a);
  });

  it('指紋に入れる値を変えると、出力が変わる', async () => {
    const a = await container.renderToString(ToolCard, { props: { t } });
    for (const k of CARD_KEYS) {
      const b = await container.renderToString(ToolCard, { props: { t: vary(t, [k]) } });
      expect(b, k).not.toBe(a);
    }
  });
});

describe('ツールのページ（メニューの外）', () => {
  const self = REAL.find((t) => t.id === PAGE) as Tool;
  const related = new Set<string>(self.r);
  const render = async (list: readonly Tool[], cats?: readonly string[]) => {
    setTools(list, cats);
    try {
      return outsideMenu(await container.renderToString(Page));
    } finally {
      setTools(REAL);
    }
  };
  /**
   * 指紋に入れない値をすべて変え、ツールを 1 つ足した一覧。自身は SELF_KEYS、関連ツールは CARD_KEYS と自身の r だけが残る。
   * カテゴリの並びも逆にして描く
   */
  const unseen = (): Tool[] => [
    ...REAL.map((t) =>
      t.id === PAGE
        ? vary(t, ['c', 's', 'ic', 'k'])
        : related.has(t.id)
          ? vary(t, ['c', 's', 'k', 'r'])
          : vary(t, ['c', 's', 't', 'd', 'ic', 'k', 'r']),
    ),
    { ...(REAL[1] as Tool), id: 'added-tool' as Tool['id'] },
  ];

  it('r が 4 件あり、関連ツールが r だけで決まる', () => {
    expect(self.r).toHaveLength(4);
  });

  it('指紋に入れない値を変えても、メニューの外は変わらない', async () => {
    const a = await render(REAL);
    expect(a).toContain('class="rail"');
    expect(a).toContain(self.t);
    expect(await render(unseen(), [...REAL_CATS].reverse())).toBe(a);
    // 入れ替えた値は、メニューの中には出る（入れ替えが部品に届いている）
    setTools(unseen(), [...REAL_CATS].reverse());
    try {
      const whole = await container.renderToString(Page);
      setTools(REAL);
      expect(whole).not.toBe(await container.renderToString(Page));
    } finally {
      setTools(REAL);
    }
  });

  it('カテゴリの並びだけを変えると、メニューの中は変わり、メニューの外は変わらない', async () => {
    // 一覧は元のまま、CATS の入れ替えだけが部品に届くことを確かめる
    const cats = [...REAL_CATS].reverse();
    expect(await render(REAL, cats)).toBe(await render(REAL));
    setTools(REAL);
    const a = await container.renderToString(Page);
    setTools(REAL, cats);
    try {
      expect(await container.renderToString(Page)).not.toBe(a);
    } finally {
      setTools(REAL);
    }
  });

  it('ほかのツールの r を変えても、メニューを含めて変わらない（メニューの単位は r を数えない）', async () => {
    setTools(REAL);
    const a = await container.renderToString(Page);
    setTools(REAL.map((t) => (t.id === PAGE ? t : vary(t, ['r']))));
    try {
      expect(await container.renderToString(Page)).toBe(a);
    } finally {
      setTools(REAL);
    }
  });

  it('自身の SELF_KEYS と、関連ツールの CARD_KEYS を変えると、メニューの外が変わる', async () => {
    const a = await render(REAL);
    for (const k of SELF_KEYS.filter((x) => x !== 'id')) {
      const b = await render(REAL.map((t) => (t.id === PAGE ? vary(t, [k]) : t)));
      expect(b, `自身の ${k}`).not.toBe(a);
    }
    const first = self.r[0] as string;
    for (const k of CARD_KEYS.filter((x) => x !== 'id')) {
      const b = await render(REAL.map((t) => (t.id === first ? vary(t, [k]) : t)));
      expect(b, `関連ツールの ${k}`).not.toBe(a);
    }
  });
});
