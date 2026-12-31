import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { SEARCH_DESCRIPTIONS, SEARCH_DESCRIPTIONS_READY } from '../../src/data/descriptions';
import { BASE, ORIGIN } from '../../src/data/redirects';
import { TOOLS } from '../../src/data/tools';

/* 全ページと部品の見本（src/gallery/）を描いて、HTML の id の重複と、本文に残った展開されていない {…} を探す。
   main の data-tool も確かめる。見本の名前は gallery/<名前> */
const PAGES = import.meta.glob<{ default: AstroComponentFactory }>([
  '../../src/pages/**/*.astro',
  '../../src/gallery/[a-z]*.astro',
]);
const name = (path: string): string =>
  path
    .replace('../../src/pages/', '')
    .replace('../../src/', '')
    .replace(/\.astro$/, '');

/** 中身をタグとして読まない要素（script・style・textarea）の中身とコメントを除いた HTML。要素のタグ自体は残す */
const markup = (html: string): string =>
  /* 先に始まった方を読む。コメントの中の <script> も、script の文字列の中の <!-- も、ほかの始まりとして読まない */
  html.replace(
    /<!--[\s\S]*?-->|(<(script|style|textarea)\b(?:"[^"]*"|'[^']*'|[^'">])*>)[\s\S]*?<\/\2\s*>/gi,
    (_, open, tag) => (open ? `${open}</${tag}>` : ''),
  );

/** 開始タグの属性の並び。属性の値の中の > で切らない */
const TAG = /<[a-zA-Z][^\s/>]*((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g;
const ATTR = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
/** 開始タグの属性（名前と値） */
const attrsOf = (attrs: string): [string, string | undefined][] =>
  [...attrs.matchAll(ATTR)].map(([, k, ...v]) => [k.toLowerCase(), v.find((x) => x !== undefined)]);

/** 2 度以上使われている id と、その回数 */
function duplicateIds(html: string): Record<string, number> {
  const seen = new Map<string, number>();
  for (const [, attrs] of markup(html).matchAll(TAG))
    for (const [k, id] of attrsOf(attrs)) if (k === 'id' && id !== undefined) seen.set(id, (seen.get(id) ?? 0) + 1);
  return Object.fromEntries([...seen].filter(([, n]) => n > 1));
}

/** 文字の中の ${…}。中の波括弧と引用符を数えて閉じ括弧を探す */
function templateExprs(text: string): string[] {
  const out: string[] = [];
  for (let at = text.indexOf('${'); at >= 0; at = text.indexOf('${', at + 2)) {
    let depth = 0;
    let quote = '';
    for (let i = at + 1; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch === '\\') i++;
        else if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        out.push(text.slice(at, i + 1));
        break;
      }
    }
  }
  return out;
}

/** 本文と属性の値に残った、テンプレートの式の書き方（`${AF}`・`{deg}`）。
   数式の括弧（<mo>{</mo>）や回数の指定（r{2,3}）は拾わない。コードを見せる code・pre と textarea の中身は見ないが、タグの属性は見る */
function unexpanded(html: string): string[] {
  const h = markup(html).replace(/(<(code|pre)\b(?:"[^"]*"|'[^']*'|[^'">])*>)[\s\S]*?<\/\2\s*>/gi, '$1</$2>');
  const pieces = [
    ...h.split(/<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">])*>/),
    ...[...h.matchAll(TAG)].flatMap(([, attrs]) => attrsOf(attrs).map(([, v]) => v ?? '')),
  ];
  return pieces.flatMap((t) => {
    const exprs = templateExprs(t);
    const rest = exprs.reduce((r, e) => r.replace(e, ''), t);
    return [...exprs, ...(rest.match(/\{[A-Za-z_$][\w$.]*\}/g) ?? [])];
  });
}

/** ページの名前 → 描いた HTML */
const html = new Map<string, string>();
beforeAll(async () => {
  const container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
  for (const [path, load] of Object.entries(PAGES))
    html.set(name(path), await container.renderToString((await load()).default));
});

describe('ページの CSS の適用範囲', () => {
  /** ページの CSS（src/tools/<id>/ の下の CSS）を持つページ */
  const styled = Object.keys(import.meta.glob('../../src/tools/*/**/*.css')).map((f) => f.split('/')[4]);

  /** ページの HTML の、data-tool を持つ要素（タグ名と値） */
  const tools = (h: string): [string, string | undefined][] =>
    [...markup(h).matchAll(TAG)].flatMap(([tag, attrs]) => {
      const v = attrsOf(attrs).find(([k]) => k === 'data-tool');
      return v ? [[tag.match(/^<([^\s/>]+)/)?.[1].toLowerCase() ?? '', v[1]] as [string, string | undefined]] : [];
    });

  it('ページの CSS を持つページは、main 1 つだけの data-tool にページの id を書く', () => {
    expect(styled.length).toBeGreaterThan(90);
    const found = Object.fromEntries([...new Set(styled)].map((id) => [id, tools(html.get(id) ?? '')] as const));
    expect(found).toEqual(Object.fromEntries([...new Set(styled)].map((id) => [id, [['main', id]]])));
  });

  it('data-tool は main のほかに付けない', () => {
    /* ほかの要素にも付けると、ページの CSS がその中にも適用される */
    const found = [...html].filter(([, h]) => tools(h).some(([tag]) => tag !== 'main')).map(([p]) => p);
    expect(found).toEqual([]);
  });
});

describe('id の重複', () => {
  it('全ページを描けている', () => {
    expect(html.size).toBeGreaterThan(100);
  });

  it('1 つのページの中で同じ id を 2 度使わない', () => {
    const found = Object.fromEntries(
      [...html].map(([p, h]) => [p, duplicateIds(h)] as const).filter(([, ids]) => Object.keys(ids).length),
    );
    expect(found).toEqual({});
  });

  it.each([
    [
      '同じ id の 2 つの要素',
      '<section id="mp3"></section><div class="tgrid" id="mp3"></div><p id="x"></p>',
      { mp3: 2 },
    ],
    ['3 つ目を足したとき', '<i id="a"></i><i id="a"></i><i id="a"></i>', { a: 3 }],
    ['style の id', '<style id="x">.a{}</style><p id="x"></p>', { x: 2 }],
    ['属性の値に > がある要素', '<b id="x"></b><div title="a > b" id="x"></div>', { x: 2 }],
    ['単引用符と引用符のない id', "<b id='x'></b><i id=x></i>", { x: 2 }],
    ['コメントの中の要素は数えない', '<!--<p id="x"></p>--><b id="x"></b><b data-id="x"></b>', {}],
    [
      'script の文字列の <!-- でコメントにしない',
      '<script>const o = "<!--";</script><p id="x"></p><i id="x"></i><!-- end -->',
      { x: 2 },
    ],
    ['textarea の中身の文字は要素として数えない', '<textarea><b id=x></b></textarea><p id=x></p>', {}],
    [
      'コメントの中の <script> で後ろを消さない',
      '<!-- <script> --><i id="x"></i><b id="x"></b><script></script>',
      { x: 2 },
    ],
  ])('%s', (_, h, want) => {
    expect(duplicateIds(h)).toEqual(want);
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
    // biome-ignore lint/suspicious/noTemplateCurlyInString: 展開されずに残った式の文字そのものを試す
    ['比較や引用符を含む式', '<p>${a > b ? 1 : 0}・${label ?? "不明"}</p>', ['${a > b ? 1 : 0}', '${label ?? "不明"}']],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: 展開されずに残った式の文字そのものを試す
    ['中に波括弧のある式', '<p>${format(v, { digits: 2 })}</p>', ['${format(v, { digits: 2 })}']],
    ['textarea の属性', '<textarea aria-label="{label}">{x}</textarea>', ['{label}']],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: 展開されずに残った式の文字そのものを試す
    ['< の比較を含む式', '<p>${a < b ? 1 : 0}</p>', ['${a < b ? 1 : 0}']],
    ['コメントの中の <script> で後ろを消さない', '<!-- <script> --><i>{deg}</i><script></script>', ['{deg}']],
  ])('%s を見つける', (_, h, want) => {
    expect(unexpanded(h)).toEqual(want);
  });

  it('式の括弧、回数の指定、コードの中は拾わない', () => {
    const h =
      '<math><mo>{</mo><mi>a</mi><mo>}</mo></math><p>r{2,3} は rr(r|ε)、{m,n} は複製</p><p><code>(a|b){k}</code></p><pre>:root {\n}</pre><p>${a</p><p>}</p>';
    expect(unexpanded(h)).toEqual([]);
  });
});

describe('検索結果に使わない部分', () => {
  it('共通メニューと共有、リセットの確認を除外し、説明文は残す', () => {
    for (const [page, source] of html) {
      if (page.startsWith('gallery/')) continue;
      const h = markup(source);
      expect(h, page).toMatch(/<div\b[^>]*\bid="menu"[^>]*\bdata-nosnippet\b/);
      // サイトの設定には共有のメニューを置かない
      if (page !== 'settings') expect(h, page).toMatch(/<div\b[^>]*\bdata-nosnippet\b[^>]*\bid="shr"/);
      expect(h, page).toMatch(/<footer\b[^>]*>\s*<div\b[^>]*\bdata-nosnippet\b/);
      if (page === 'index') {
        expect(h).toMatch(/<div\b[^>]*\bdata-nosnippet\b[^>]*\bclass="toc-g/);
        expect(h).toMatch(/class="unit"/);
      }
      if (h.includes('id="rstq"')) expect(h, page).toMatch(/<div\b[^>]*\bdata-nosnippet\b[^>]*\bid="rstq"/);
      // 説明文と工程の文章を囲む要素も含め、除外されていないことを確かめる。
      const stack: { tag: string; excluded: boolean; prose: boolean }[] = [];
      for (const match of h.matchAll(/<\/?([a-zA-Z][\w-]*)\b[^>]*>/g)) {
        const [tagText, rawTag] = match;
        const tag = rawTag.toLowerCase();
        if (tagText.startsWith('</')) {
          const index = stack.findLastIndex((item) => item.tag === tag);
          if (index >= 0) stack.length = index;
          continue;
        }
        const marked = /\bdata-nosnippet\b/.test(tagText);
        if (marked) expect(['div', 'span', 'section'], `${page}: ${tagText}`).toContain(tag);
        const excluded = (stack.at(-1)?.excluded ?? false) || marked;
        if (page === 'index' && tag === 'a' && /\bclass="unit"/.test(tagText)) expect(excluded, tagText).toBe(false);
        const prose =
          (stack.at(-1)?.prose ?? false) ||
          /\bid="desc"/.test(tagText) ||
          /(?:^|\s)(?:how-d|tip)(?:\s|$)/.test(tagText.match(/\bclass="([^"]*)"/)?.[1] ?? '');
        if (prose) expect(excluded, `${page}: ${tagText}`).toBe(false);
        if (page === 'timer555' && /(?:^|\s)sc(?:\s|$)/.test(tagText.match(/\bclass="([^"]*)"/)?.[1] ?? ''))
          expect(excluded, `${page}: ${tagText}`).toBe(true);
        if (/\bclass="[^"]*\bhow-f\b/.test(tagText)) expect(excluded, page).toBe(true);
        if (
          !/^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(tag) &&
          !tagText.endsWith('/>')
        )
          stack.push({ tag, excluded, prose });
      }
    }
  });
});

describe('検索と共有の説明', () => {
  it('検索用の文は meta description にだけ使い、共有はカードの文を使う', () => {
    for (const tool of TOOLS) {
      const h = html.get(tool.id);
      expect(h, tool.id).toBeDefined();
      const head = (h ?? '').split('</head>')[0];
      const meta = Object.fromEntries(
        [...head.matchAll(TAG)].flatMap(([tag, attrs]) => {
          if (!/^<meta\b/i.test(tag)) return [];
          const a = Object.fromEntries(attrsOf(attrs));
          const key = a.name ?? a.property;
          return key ? [[key, a.content]] : [];
        }),
      );
      expect(meta.description, tool.id).toBe(
        SEARCH_DESCRIPTIONS_READY ? (SEARCH_DESCRIPTIONS[tool.id] ?? tool.d) : tool.d,
      );
      expect(meta['og:description'], tool.id).toBe(tool.d);
    }
  });
});
