import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASE, ORIGIN } from '../../src/data/redirects';

/*
 * 選択肢の長い行（ChoiceRow の long）を付けた行。外すと、パネルが 440px 未満でセグメントボタンの文字が切れる。
 * 画面の幅 412px で切れるのは bun run layout が見つけるが、762〜922px で切れる行は既定の検査幅に無いので、ここで付いていることを確かめる
 */
const LONG: Record<string, string[]> = {
  engine: ['p-pr', 'p-sl'],
  'fm-synthesizer': ['p-dst'],
  'logic-gates': ['p-wave'],
  moon: ['p-sp', 'p-lab'],
  jupiter: ['p-sp'],
  saturn: ['p-sp'],
};

const PAGES = import.meta.glob<{ default: AstroComponentFactory }>('../../src/pages/*.astro');
const html = new Map<string, string>();

beforeAll(async () => {
  const container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
  for (const page of Object.keys(LONG)) {
    const load = PAGES[`../../src/pages/${page}.astro`];
    if (load) html.set(page, await container.renderToString((await load()).default));
  }
});

/** id の要素の class 属性。見つからなければ null */
function classOf(src: string, id: string): string[] | null {
  const m = new RegExp(`<div class="([^"]*)" id="${id}"`).exec(src);
  return m?.[1] ? m[1].split(/\s+/) : null;
}

describe('選択肢の長い行に long が付いている', () => {
  for (const [page, ids] of Object.entries(LONG))
    for (const id of ids)
      it(`${page} の #${id}`, () => {
        const src = html.get(page);
        expect(src, `${page} を描けない`).toBeDefined();
        expect(classOf(src as string, id)).toEqual(expect.arrayContaining(['prow', 'segr', 'long']));
      });
});
