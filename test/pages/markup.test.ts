import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASE, ORIGIN } from '../../src/data/redirects';

/* 全ページを描いて、HTML の id の重複と、本文に残った展開されていない {…} を探す */
const PAGES = import.meta.glob<{ default: AstroComponentFactory }>('../../src/pages/**/*.astro');
const name = (path: string): string => path.replace('../../src/pages/', '').replace(/\.astro$/, '');

/** 今ある id の重複（ページ → id）。直したら消す。残すとテストが落ちる */
const DUPLICATE_IDS: Record<string, string[]> = {
  /* ページの格子とメニューのカテゴリの枠（mp0〜）が同じ id。$('#mp3') と #mp3 の規則がメニューの枠を指す */
  mp3: ['mp3'],
  /* 仕組みの小さな図ごとに、同じ中身の矢印の marker を置いている */
  oversampling: ['os-ah'],
  'sampling-theorem': ['smp-ah'],
  'state-machine': ['sm-hwa'],
};

/** script・style を除いた HTML */
const markup = (html: string): string => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');

/** 2 度以上使われている id */
function duplicateIds(html: string): string[] {
  const seen = new Map<string, number>();
  for (const [, id] of markup(html).matchAll(/<[a-zA-Z][^>]*?\sid="([^"]*)"/g)) seen.set(id, (seen.get(id) ?? 0) + 1);
  return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
}

/** 本文と属性の値に残った、テンプレートの式の書き方（`${AF}`・`{deg}`）。
   数式の括弧（<mo>{</mo>）や回数の指定（r{2,3}）は拾わない。コードを見せる code・pre・textarea の中は見ない */
function unexpanded(html: string): string[] {
  const text = markup(html)
    .replace(/<(code|pre|textarea)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  return [...text.matchAll(/\$\{[^}<>"]*\}|\{[A-Za-z_$][\w$.]*\}/g)].map((m) => m[0]);
}

/** ページの名前 → 描いた HTML */
const html = new Map<string, string>();
beforeAll(async () => {
  const container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
  for (const [path, load] of Object.entries(PAGES))
    html.set(name(path), await container.renderToString((await load()).default));
});

describe('id の重複', () => {
  it('全ページを描けている', () => {
    expect(html.size).toBeGreaterThan(100);
  });

  it('1 つのページの中で同じ id を 2 度使わない', () => {
    const found = Object.fromEntries([...html].map(([p, h]) => [p, duplicateIds(h)]).filter(([, ids]) => ids.length));
    expect(found).toEqual(DUPLICATE_IDS);
  });

  it('重なった id を見つける', () => {
    expect(duplicateIds('<section id="mp3"></section><div class="tgrid" id="mp3"></div><p id="x"></p>')).toEqual([
      'mp3',
    ]);
  });
});

describe('展開されていない {…}', () => {
  it('本文と属性に残っていない', () => {
    const found = Object.fromEntries([...html].map(([p, h]) => [p, unexpanded(h)]).filter(([, s]) => s.length));
    expect(found).toEqual({});
  });

  it.each([
    // biome-ignore lint/suspicious/noTemplateCurlyInString: 展開されずに残った式の文字そのものを試す
    ['JS のテンプレート文字列（moon）', '<p>輝面比 k = ${AF}${sp}</p>', ['${AF}', '${sp}']],
    ['Astro の式（solar）', '<p>高度 -0.83{deg} の線</p>', ['{deg}']],
    ['属性の値', '<button aria-label="{label}"></button>', ['{label}']],
  ])('%s を見つける', (_, h, want) => {
    expect(unexpanded(h)).toEqual(want);
  });

  it('式の括弧、回数の指定、コードの中は拾わない', () => {
    const h =
      '<math><mo>{</mo><mi>a</mi><mo>}</mo></math><p>r{2,3} は rr(r|ε)、{m,n} は複製</p><p><code>(a|b){k}</code></p><pre>:root {\n}</pre>';
    expect(unexpanded(h)).toEqual([]);
  });
});
