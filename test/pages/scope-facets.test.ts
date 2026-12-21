import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import { CARD_KEYS } from '../../scripts/local-checks-facets';
import Rail from '../../src/components/Rail.astro';
import ToolCard from '../../src/components/ToolCard.astro';
import { BASE, ORIGIN } from '../../src/data/redirects';
import { TOOLS } from '../../src/data/tools';

/*
 * 崩れの検査の範囲（scripts/local-checks-scope.ts）は、一覧（data/tools.ts）を読み手ごとの値だけで数える。
 * ここでは、数えない値が実際の出力に出ないことを部品を描いて確かめる。部品の使い方を変えてここが落ちたら、
 * scripts/local-checks-facets.ts の用途の表も直す
 */
let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
});

/** ツールの項目の、指定した値だけを別の値にしたもの */
const vary = (t: (typeof TOOLS)[number], keys: readonly string[]) => {
  const out: Record<string, unknown> = { ...t };
  for (const k of keys) out[k] = Array.isArray(out[k]) ? ['x'] : `${String(out[k])}-別`;
  return out as unknown as (typeof TOOLS)[number];
};

/** メニュー（#menu）の中を外した HTML */
const outsideMenu = (html: string) => html.replace(/<div class="menu" id="menu"[\s\S]*<\/header>/, '</header>');

describe('関連ツールのカード（ToolCard、絞り込みなし）', () => {
  const t = TOOLS[0] as (typeof TOOLS)[number];
  const others = Object.keys(t).filter((k) => !(CARD_KEYS as readonly string[]).includes(k));

  it('指紋に入れない値（c・k・r）を変えても、出力は変わらない', async () => {
    expect(others.sort()).toEqual(['c', 'k', 'r']);
    const a = await container.renderToString(ToolCard, { props: { t } });
    const b = await container.renderToString(ToolCard, { props: { t: vary(t, others) } });
    expect(b).toBe(a);
  });

  it('指紋に入れる値を変えると、出力が変わる', async () => {
    const a = await container.renderToString(ToolCard, { props: { t } });
    for (const k of CARD_KEYS.filter((x) => x !== 'ic')) {
      const b = await container.renderToString(ToolCard, { props: { t: vary(t, [k]) } });
      expect(b, k).not.toBe(a);
    }
  });
});

describe('上部の帯（Rail）', () => {
  it('現在地のツールを変えても、メニューの外は変わらない（一覧の値はメニューの中だけに出る）', async () => {
    const ids = [TOOLS[0]?.id, TOOLS.find((t) => t.c !== TOOLS[0]?.c)?.id, undefined];
    const outs = await Promise.all(
      ids.map(async (current) =>
        outsideMenu(await container.renderToString(Rail, { props: { current, page: '名前' } })),
      ),
    );
    expect(outs[0]).toContain('class="rail"');
    expect(outs[0]).not.toContain('id="menu"');
    for (const o of outs) expect(o).toBe(outs[0]);
    for (const t of TOOLS.slice(0, 5)) expect(outs[0]).not.toContain(t.t);
  });
});
