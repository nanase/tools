import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { layoutRelatedSpec, readArtIndex, readTools, relatedToolsSpec } from '../../scripts/local-checks-facets';
import { groupsOf, menuPages, type Need, scopeOf, type Tree } from '../../scripts/local-checks-scope';
import { ART } from '../../src/data/card-art';
import { TOOLS } from '../../src/data/tools';

/** ファイルの道筋 → 中身から作る木。blob の id は中身のハッシュ */
function tree(files: Record<string, string>): Tree {
  const paths = Object.keys(files).sort();
  return {
    oid: (p) => (p in files ? createHash('sha1').update(files[p]).digest('hex') : undefined),
    read: (p) => {
      if (!(p in files)) throw new Error(`no ${p}`);
      return files[p];
    },
    paths: () => paths,
  };
}

const REAL_RELATED = readFileSync(new URL('../../src/lib/page/related.ts', import.meta.url), 'utf8');

/** 一覧の 1 件の書き方 */
const item = (id: string, c: string, ic: string, r: string[], extra = '') =>
  `  {\n    id: '${id}',\n    c: '${c}',\n    t: '${id} の名前',\n    d: '${id} の説明',\n    ic: '${ic}',\n    r: [${r.map((x) => `'${x}'`).join(', ')}],\n    k: '${id} 語${extra}',\n  },\n`;
const ITEMS: [string, string, string, string[]][] = [
  ['a', 'X', 'aa', ['b', 'c', 'd', 'e']],
  ['b', 'X', 'bb', ['a', 'c', 'd', 'e']],
  ['c', 'Y', 'cc', ['d', 'a', 'b', 'e']],
  ['d', 'Y', 'dd', ['c', 'a', 'b', 'e']],
  ['e', 'Z', 'ee', ['f', 'a', 'b', 'c']],
  ['f', 'Z', 'ff', ['e', 'a', 'b', 'c']],
];
const toolsTs = (items = ITEMS, tail = 'export const TOOLS: readonly Tool[] = LIST;') =>
  `import { foldKey } from '@lib/ui/dom';\nexport const CATS = ['X', 'Y', 'Z'] as const;\nconst LIST = [\n${items
    .map(([id, c, ic, r]) => item(id, c, ic, r))
    .join(
      '',
    )}] as const satisfies readonly ToolDef[];\nexport interface Tool { id: string }\n${tail}\nexport const keys = (t: Tool) => foldKey(String(t));\n`;
const ARTS_KEYS = ['aa', 'bb', 'cc', 'ee', 'ff'];
const cardArtTs = (arts = 'aa,\n  bb,\n  cc,\n  dd,\n  ee,\n  ff,') =>
  `${ARTS_KEYS.map((k) => `import * as ${k} from '@lib/cards/arts/${k}';\n`).join('')}import * as dd from '../tools/d/card-dd';\nconst ARTS = {\n  ${arts}\n};\nconst entries = Object.entries(ARTS);\nexport const ART = Object.fromEntries(entries.map(([k, m]) => [k, m.art]));\nexport const artAt = (k: keyof typeof ARTS) => ARTS[k].art(0);\n`;
const page = (id: string, client = '') =>
  `---\nimport ToolLayout from '@components/ToolLayout.astro';\n---\n<ToolLayout id="${id}" />${client ? `\n<script>\n  import '${client}';\n</script>` : ''}`;

/** 一覧・図柄の索引・カードの部品・関連ツール・メニューを持つ小さなリポジトリ */
const BASE: Record<string, string> = {
  'package.json': '{"scripts":{"build":"astro build"}}',
  'bun.lock': 'lock',
  'tsconfig.json': '{"compilerOptions":{"paths":{"@lib/*":["./src/lib/*"],"@components/*":["./src/components/*"]}}}',
  'astro.config.ts': 'export default {};',
  'scripts/node.ts': 'export {};',
  'scripts/layout.ts': 'export {};',
  'src/lib/ui/dom.ts': 'export const foldKey = (s: string) => s;',
  'src/lib/page/related.ts': REAL_RELATED,
  'src/lib/shared/geo.ts': 'export const G = 1;',
  'src/data/tools.ts': toolsTs(),
  'src/data/card-art.ts': cardArtTs(),
  ...Object.fromEntries(ARTS_KEYS.map((k) => [`src/lib/cards/arts/${k}.ts`, `export const art = () => '${k}';`])),
  'src/lib/cards/arts/cc.ts': "import { G } from '@lib/shared/geo';\nexport const art = () => 'cc' + G;",
  'src/tools/d/card-dd.ts': "import { M } from './model';\nexport const art = () => 'dd' + M;",
  'src/tools/d/model.ts': 'export const M = 1;',
  'src/tools/d/client.ts': "import { M } from './model';\nconsole.log(M);",
  'src/tools/c/client.ts': "import { G } from '@lib/shared/geo';\nconsole.log(G);",
  'src/scripts/card-arts.ts': "export const LOAD = import.meta.glob(['@lib/cards/arts/*.ts', '../tools/*/card-*.ts']);",
  'src/scripts/card-motion.ts':
    "import { LOAD } from './card-arts';\nnew Worker(new URL('./card-worker.ts', import.meta.url));\nLOAD;",
  'src/scripts/card-worker.ts': "import { LOAD } from './card-arts';\nLOAD;",
  'src/components/ToolCard.astro':
    "---\nimport { artAt } from '../data/card-art';\nimport { keys } from '../data/tools';\n---\n<a />\n<script>\n  import '../scripts/card-motion';\n</script>",
  'src/components/RelatedTools.astro':
    "---\nimport { relatedOf } from '@lib/page/related';\nimport { TOOLS, type ToolId } from '../data/tools';\nimport ToolCard from './ToolCard.astro';\n\ninterface Props {\n  current: ToolId;\n}\nconst { current } = Astro.props;\nconst list = relatedOf(TOOLS, current);\n---\n<div class=\"units\">\n  {list.map((t) => <ToolCard t={t} />)}\n</div>",
  'src/components/Rail.astro': '---\nimport { CATS, TOOLS } from \'../data/tools\';\n---\n<header class="rail" />',
  'src/layouts/SiteLayout.astro':
    "---\nimport Rail from '../components/Rail.astro';\nimport { TOOLS } from '../data/tools';\n---\n<Rail /><slot />",
  'src/components/ToolLayout.astro':
    "---\nimport RelatedTools from '@components/RelatedTools.astro';\nimport { TOOLS } from '../data/tools';\nimport SiteLayout from '../layouts/SiteLayout.astro';\n\nconst { id } = Astro.props;\nconst tool = TOOLS.find((t) => t.id === id);\n---\n<SiteLayout title={tool.t}><RelatedTools current={id} /></SiteLayout>",
  'src/pages/index.astro':
    "---\nimport ToolCard from '@components/ToolCard.astro';\nimport { CATS, TOOLS } from '../data/tools';\nimport SiteLayout from '../layouts/SiteLayout.astro';\n---\n<SiteLayout><ToolCard /></SiteLayout>",
  'src/pages/menu-art.json.ts':
    "import { artAt } from '../data/card-art';\nimport { TOOLS } from '../data/tools';\nexport const GET = () => TOOLS.map((t) => artAt(t.ic));",
  'src/pages/a.astro': page('a'),
  'src/pages/b.astro': page('b'),
  'src/pages/c.astro': page('c', '../tools/c/client'),
  'src/pages/d.astro': page('d', '../tools/d/client'),
  'src/pages/e.astro': page('e'),
  'src/pages/f.astro': page('f'),
};
const ALL = ['a', 'b', 'c', 'd', 'e', 'f', 'index'];
/** メニューだけが変わったときに調べるページ。カテゴリ（X・Y・Z）ごとに 1 ページと、トップ */
const REPS = ['a', 'c', 'e', 'index'];
const change = (files: Record<string, string | null>, from = BASE): Record<string, string> => {
  const out = { ...from };
  for (const [k, v] of Object.entries(files))
    if (v === null) delete out[k];
    else out[k] = v;
  return out;
};
const scope = (files: Record<string, string | null>, from = BASE): Map<string, Need> =>
  scopeOf(tree(from), tree(change(files, from)));
/** 本文を調べ直すページ */
const body = (s: Map<string, Need>) => [...s].filter(([, n]) => n.units.normal).map(([p]) => p);
/** メニューを調べ直すページ */
const menu = (s: Map<string, Need>) => [...s].filter(([, n]) => n.units.menu).map(([p]) => p);
const edit = (path: string, from: string, to: string) => {
  const s = BASE[path];
  if (s === undefined || !s.includes(from)) throw new Error(`${path} に ${from} がない`);
  return { [path]: s.replace(from, to) };
};

describe('小さなリポジトリの前提', () => {
  it('一覧と図柄の索引を読み、ツールのページは関連ツールの図柄だけに絞る', () => {
    const g = groupsOf(tree(BASE));
    expect(g.tools?.items.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(g.arts?.specs.size).toBe(6);
    expect([...(g.use.get('a')?.keys ?? [])].sort()).toEqual(['bb', 'cc', 'dd', 'ee']);
    expect(g.use.get('index')?.keys).toBeNull();
    // 図柄の索引から絞った図柄のファイルには進まない。ほかの経路（ページの本体）からは進む
    expect(g.own.get('a')?.has('src/lib/cards/arts/ff.ts')).toBe(false);
    expect(g.own.get('e')?.has('src/lib/cards/arts/ff.ts')).toBe(true);
    expect(g.own.get('d')?.has('src/tools/d/model.ts')).toBe(true);
    expect(g.own.get('d')?.has('src/tools/d/card-dd.ts')).toBe(false);
    // 絞って読まなくなった図柄を、どこからもたどれないファイルに数えない
    expect(g.unreached).toEqual([]);
  });
});

describe('一覧にない下の階層のページ', () => {
  const SUB = {
    'src/pages/a/old.astro':
      "---\nimport SiteLayout from '../../layouts/SiteLayout.astro';\n---\n<SiteLayout><p>old</p></SiteLayout>",
  };

  it('範囲に入り、メニューだけが変わったときの代表にもなる', () => {
    const s = scope(SUB);
    expect(body(s)).toEqual(['a/old']);
    expect([...(menuPages(groupsOf(tree(change(SUB)))) ?? [])].sort()).toEqual(['a', 'a/old', 'c', 'e', 'index']);
  });
});

describe('一覧の用途ごとの範囲', () => {
  it('k だけを変えると、トップの本文と代表のページのメニュー', () => {
    const s = scope(edit('src/data/tools.ts', "k: 'a 語'", "k: 'a 語 足した語'"));
    expect(body(s)).toEqual(['index']);
    expect(menu(s)).toEqual(REPS);
  });

  it('r の順を変えると、そのツールとトップの本文。メニューは r を使わないので変わらない', () => {
    const s = scope(edit('src/data/tools.ts', "r: ['b', 'c', 'd', 'e']", "r: ['c', 'b', 'd', 'e']"));
    expect(body(s)).toEqual(['a', 'index']);
    expect(menu(s)).toEqual(['a', 'index']);
  });

  it('関連ツールの選んだ結果が同じなら、c を変えてもツールのページの本文は変わらない', () => {
    const s = scope(edit('src/data/tools.ts', "id: 'e',\n    c: 'Z'", "id: 'e',\n    c: 'X'"));
    expect(body(s)).toEqual(['index']);
    // カテゴリ Z の代表は、残った f に替わる
    expect(menu(s)).toEqual(['a', 'c', 'f', 'index']);
  });

  it('r が足りないツールは補った結果で数え、ほかのツールのカテゴリの変更で補う先が変わると入る', () => {
    const short = change(edit('src/data/tools.ts', "r: ['f', 'a', 'b', 'c']", "r: ['f']"));
    // e は f のほか、同じカテゴリ（Z）が無いので、ほかのカテゴリの並び順（a・b・c）で補う。d を Y から Z に移すと d が先に入る
    const s = scopeOf(
      tree(short),
      tree(
        change(
          { 'src/data/tools.ts': short['src/data/tools.ts'].replace("id: 'd',\n    c: 'Y'", "id: 'd',\n    c: 'Z'") },
          short,
        ),
      ),
    );
    expect(body(s)).toEqual(['e', 'index']);
  });

  it('t を変えると、自身・そのカードを出すページ・トップの本文', () => {
    const s = scope(edit('src/data/tools.ts', "t: 'f の名前'", "t: 'f の新しい名前'"));
    expect(body(s)).toEqual(['e', 'f', 'index']);
    expect(menu(s)).toEqual(['a', 'c', 'e', 'f', 'index']);
  });

  it('ic を変えると、そのカードを出すページとトップの本文。自身は ic を出さない', () => {
    const s = scope(edit('src/data/tools.ts', "ic: 'ff'", "ic: 'aa'"));
    expect(body(s)).toEqual(['e', 'index']);
  });

  it('ツールを足すと、トップと、関連ツールで新しいツールを出すページ', () => {
    const items: typeof ITEMS = [...ITEMS, ['g', 'Z', 'aa', ['a', 'b', 'c', 'd']]];
    const s = scope({
      'src/data/tools.ts': toolsTs(items.map((x) => (x[0] === 'f' ? ['f', 'Z', 'ff', ['g', 'e', 'a', 'b']] : x))),
      'src/pages/g.astro': page('g'),
    });
    expect(body(s)).toEqual(['f', 'g', 'index']);
    expect(menu(s)).toEqual(['a', 'c', 'e', 'f', 'g', 'index']);
  });
});

describe('メニューだけが変わったときの代表のページ', () => {
  it('カテゴリごとに 1 ページと、一覧にないページを選ぶ', () => {
    expect([...(menuPages(groupsOf(tree(BASE))) ?? [])].sort()).toEqual(REPS);
  });

  it('時間のかかるページは、同じカテゴリにほかのページがあれば選ばない', () => {
    const rename = (cats: (c: string) => string) =>
      change({
        'src/data/tools.ts': toolsTs([['lens', cats('X'), 'aa', ['b', 'c', 'd', 'e']], ...ITEMS]),
        'src/pages/lens.astro': page('lens'),
      });
    expect([...(menuPages(groupsOf(tree(rename((c) => c)))) ?? [])].sort()).toEqual(REPS);
    // ほかにページのないカテゴリなら選ぶ
    expect([...(menuPages(groupsOf(tree(rename(() => 'W')))) ?? [])].sort()).toEqual([...REPS, 'lens'].sort());
  });

  it('カテゴリの先頭に新しいページを足しても、前からあるページを選び、メニューの境目の前後の幅を調べる', () => {
    const s = scope({
      'src/data/tools.ts': toolsTs([['g', 'X', 'aa', ['b', 'c', 'd', 'e']], ...ITEMS]),
      'src/pages/g.astro': page('g'),
      'src/lib/cards/arts/ff.ts': "import './ff.css';\nexport const art = () => 'ff';",
      'src/lib/cards/arts/ff.css': '@media (max-width:620px){.ff{margin:0}}',
    });
    expect(menu(s)).toEqual(['a', 'c', 'e', 'g', 'index']);
    expect(s.get('a')?.widths).toEqual(['412t', '620', '621', '1000', '1280']);
  });

  it('ページのないツールは選ばない', () => {
    const files = change({ 'src/pages/a.astro': null });
    expect([...(menuPages(groupsOf(tree(files))) ?? [])].sort()).toEqual(['b', 'c', 'e', 'index']);
  });

  it('一覧が読めなければ絞らず、全ページのメニューを調べる', () => {
    const odd = change({ 'src/data/tools.ts': toolsTs(ITEMS, 'export const TOOLS = LIST.filter(Boolean);') });
    expect(menuPages(groupsOf(tree(odd)))).toBeNull();
    const s = scope({ 'src/lib/cards/arts/aa.ts': "export const art = () => 'aa2';" }, odd);
    expect(menu(s)).toEqual(ALL);
  });
});

describe('図柄の範囲', () => {
  it('図柄のファイルを変えると、そのカードを出すページとトップの本文と、代表のページのメニュー', () => {
    const s = scope({ 'src/lib/cards/arts/ff.ts': "export const art = () => 'ff2';" });
    expect(body(s)).toEqual(['e', 'index']);
    expect(menu(s)).toEqual(REPS);
  });

  it('図柄とツールの本体が共有するファイルは、本体のページも、そのカードを出すページも入る', () => {
    const s = scope({ 'src/tools/d/model.ts': 'export const M = 2;' });
    expect(body(s)).toEqual(['a', 'b', 'c', 'd', 'index']);
    const t = scope({ 'src/lib/shared/geo.ts': 'export const G = 2;' });
    // cc を出すのは a・b・d・e・f。c は本体が読む
    expect(body(t)).toEqual(ALL);
  });

  it('図柄の索引に図柄を足すだけなら、ほかのツールのページの本文は変わらない', () => {
    const s = scope({
      'src/data/card-art.ts': cardArtTs('aa,\n  bb,\n  cc,\n  dd,\n  ee,\n  ff,\n  gg,').replace(
        "import * as ff from '@lib/cards/arts/ff';\n",
        "import * as ff from '@lib/cards/arts/ff';\nimport * as gg from '@lib/cards/arts/gg';\n",
      ),
      'src/lib/cards/arts/gg.ts': "export const art = () => 'gg';",
    });
    expect(body(s)).toEqual(['index']);
  });

  it('関連ツールが変わって新しく出す図柄に幅の境目があれば、その前後の幅を足す', () => {
    const base = change({ 'src/lib/cards/arts/ff.ts': "export const art = () => '(max-width:620px)';" });
    const s = scopeOf(
      tree(base),
      tree(change(edit('src/data/tools.ts', "r: ['b', 'c', 'd', 'e']", "r: ['b', 'c', 'd', 'f']"), base)),
    );
    expect(s.get('a')?.widths).toEqual(['412t', '620', '621', '1000', '1280']);
  });
});

describe('絞れないときは全体に戻す', () => {
  const artChange = { 'src/lib/cards/arts/ff.ts': "export const art = () => 'ff2';" };

  it('ARTS が読めない形なら、図柄のファイルの変更で全ページの本文', () => {
    const odd = change({ 'src/data/card-art.ts': cardArtTs("aa,\n  bb,\n  cc,\n  dd,\n  ee,\n  ['f' + 'f']: ff,") });
    expect(groupsOf(tree(odd)).arts).toBeNull();
    expect(body(scope(artChange, odd))).toEqual(ALL);
  });

  it('図柄の表（glob）が索引と違うファイルを指すなら、絞らない', () => {
    const odd = change({ 'src/lib/cards/arts/zz.ts': "export const art = () => 'zz';" });
    expect(groupsOf(tree(odd)).arts).toBeNull();
  });

  it('図柄の表をカードの部品のほかから読むページは、全部の図柄', () => {
    const odd = change({
      'src/pages/a.astro': page('a', '../tools/a/client'),
      'src/tools/a/client.ts': "import { LOAD } from '../../scripts/card-arts';\nLOAD;",
    });
    expect(groupsOf(tree(odd)).use.get('a')?.keys).toBeNull();
    expect(body(scope(artChange, odd))).toEqual(['a', 'e', 'index']);
  });

  it('TOOLS が LIST をそのまま出さなければ、一覧はファイル全体で数える', () => {
    const odd = change({
      'src/data/tools.ts': toolsTs(ITEMS, "export const TOOLS: readonly Tool[] = LIST.filter((t) => t.id !== 'f');"),
    });
    expect(groupsOf(tree(odd)).tools).toBeNull();
    expect(
      body(scope({ 'src/data/tools.ts': odd['src/data/tools.ts'].replace("k: 'a 語'", "k: 'a 語2'") }, odd)),
    ).toEqual(ALL);
  });

  it('知らない項目がある一覧は読まない', () => {
    expect(readTools(toolsTs().replace("k: 'a 語',", "k: 'a 語',\n    x: '1',"))).toBeNull();
    expect(readTools(toolsTs().replace("t: 'a の名前',", "t: 'a の' + '名前',"))).toBeNull();
    expect(readTools(toolsTs().replace("id: 'b'", "id: 'a'"))).toBeNull();
  });

  it('省いてもよい項目 s（副のカテゴリ）を読み、変えるとトップの本文と代表のページのメニュー', () => {
    const add = edit('src/data/tools.ts', "c: 'X',\n    t: 'b の名前'", "c: 'X',\n    s: ['Y'],\n    t: 'b の名前'");
    expect(readTools(add['src/data/tools.ts'])?.items[1]?.s).toEqual(['Y']);
    expect(readTools(add['src/data/tools.ts'].replace("s: ['Y']", "s: 'Y'"))).toBeNull();
    expect(body(scope(add))).toEqual(['index']);
    expect(menu(scope(add))).toEqual(REPS);
  });

  it('全ページに効く入口から一覧を読むなら、一覧はファイル全体で数える', () => {
    const odd = change({ 'scripts/layout.ts': "import { TOOLS } from '../src/data/tools';\nTOOLS;" });
    expect(groupsOf(tree(odd)).tools).toBeNull();
  });

  it('一覧を知らない部品が読むページは、一覧をファイル全体で数える', () => {
    const odd = change({
      'src/pages/a.astro': page('a', '../tools/a/client'),
      'src/tools/a/client.ts': "import { TOOLS } from '../../data/tools';\nTOOLS;",
    });
    expect(body(scope(edit('src/data/tools.ts', "k: 'b 語'", "k: 'b 語2'"), odd))).toEqual(['a', 'index']);
  });

  it('「関連ツール」パネルをツールのページのレイアウトのほかが読むなら、一覧も図柄も全体で数える', () => {
    // 間に部品を挟むと、パネルに渡す id がページ自身のものか分からない
    const odd = change({
      'src/components/Wrap.astro':
        '---\nimport RelatedTools from \'@components/RelatedTools.astro\';\n---\n<RelatedTools current="e" />',
      'src/components/ToolLayout.astro': BASE['src/components/ToolLayout.astro'].replace(
        "import RelatedTools from '@components/RelatedTools.astro';",
        "import Wrap from '@components/Wrap.astro';",
      ),
    });
    expect(groupsOf(tree(odd)).use.get('a')?.relatedOk).toBe(false);
    expect(body(scope({ 'src/lib/cards/arts/ff.ts': "export const art = () => 'ff2';" }, odd))).toEqual(ALL);
    expect(body(scope(edit('src/data/tools.ts', "t: 'f の名前'", "t: 'f の新しい名前'"), odd))).toEqual(ALL);
  });

  it('メニューで一覧を知らないファイルが読むなら、メニューは一覧をファイル全体で数える', () => {
    const odd = change({
      'src/data/menu.ts': "import { TOOLS } from './tools';\nexport const FIRST = TOOLS.map((t) => t.r[0]);",
      'src/pages/menu-art.json.ts': `${BASE['src/pages/menu-art.json.ts']}\nimport { FIRST } from '../data/menu';\nFIRST;`,
    });
    expect(groupsOf(tree(odd)).menuToolsOk).toBe(false);
    const s = scope(
      { 'src/data/tools.ts': odd['src/data/tools.ts'].replace("r: ['b', 'c', 'd', 'e']", "r: ['c', 'b', 'd', 'e']") },
      odd,
    );
    expect(menu(s)).toEqual(ALL);
  });

  it('図柄の索引が、ARTS に入れた図柄をほかの import でも読むなら絞らない', () => {
    const odd = change({
      'src/data/card-art.ts': `import { art as fallback } from '@lib/cards/arts/ff';\n${cardArtTs()}export const other = () => fallback();\n`,
    });
    expect(groupsOf(tree(odd)).arts).toBeNull();
    expect(body(scope(artChange, odd))).toEqual(ALL);
  });

  it('図柄の索引が、特定のキーの図柄や式で選んだ図柄を読むなら絞らない', () => {
    for (const read of ["ARTS['ff'].art(0)", 'ARTS.ff.art(0)', "ARTS['f' + 'f'].art(0)", 'ff.art(0)'])
      expect(readArtIndex(`${cardArtTs()}export const fallback = () => ${read};\n`), read).toBeNull();
  });

  it('図柄の索引が、ARTS を列挙して特定の図柄を選ぶなら絞らない', () => {
    for (const read of [
      'Object.values(ARTS).at(0)?.art(0)',
      'entries.at(0)?.[1].art(0)',
      "entries.find(([k]) => k === 'a' + 'a')?.[1].art(0)",
      'Object.values(ART).at(0)?.(0)',
      '(() => { const k = Object.keys(ARTS)[0] as keyof typeof ARTS; return ARTS[k].art(0); })()',
      // 表を作る map の結果を、表にする前に加工する
      'entries.map(([k, m]) => [k, m.art]).at(0)',
      'Math.max(...entries.map(([k, m]) => [k, m.loop]).map(([, l]) => Number(l)))',
      'Object.values(Object.fromEntries(entries.map(([k, m]) => [k, m.art]))).at(0)',
      // 引数で引く関数を、ファイルの中で選んだキーで呼ぶ
      "artAt(['a', 'a'].join('') as keyof typeof ARTS)",
      'ART',
      // 引数を隠すか書き換えてから引く
      "((k: string) => { { const k2 = k; const k = 'a' + 'a'; return ARTS[k as keyof typeof ARTS].art(0); } })('')",
    ])
      expect(readArtIndex(`${cardArtTs()}export const badge = () => ${read};\n`), read).toBeNull();
  });

  it('引数で引く関数は、本体が式で、引数をそこでだけ使う形だけを許す', () => {
    const base = cardArtTs();
    expect(readArtIndex(base)).not.toBeNull();
    const artAt = 'export const artAt = (k: keyof typeof ARTS) => ARTS[k].art(0);';
    for (const fn of [
      "(k: keyof typeof ARTS) => { k = ('a' + 'a') as keyof typeof ARTS; return ARTS[k].art(0); }",
      "(k: keyof typeof ARTS) => ((k = ('a' + 'a') as keyof typeof ARTS), ARTS[k].art(0))",
      // 2 つ目の引数の既定値で、引くキーを変える
      "(k: keyof typeof ARTS, j: keyof typeof ARTS = ('b' + 'b') as keyof typeof ARTS) => ARTS[j].art(0)",
      '(...[k]: (keyof typeof ARTS)[]) => ARTS[k as keyof typeof ARTS].art(0)',
      "(k: keyof typeof ARTS = 'bb') => ARTS[k].art(0)",
    ])
      expect(readArtIndex(base.replace(artAt, `export const artAt = ${fn};`)), fn).toBeNull();
    // 形が正しくても、let で宣言すればあとで書き換えられる
    expect(readArtIndex(base.replace(artAt, artAt.replace('const', 'let')))).toBeNull();
  });

  it('「関連ツール」パネルが、一覧を加工した部品から読むなら、図柄も全体で数える', () => {
    // 加工した一覧で選ぶと、relatedOf(一覧) と違うツールが出る
    const odd = change({
      'src/data/available.ts':
        "import { TOOLS as ALL } from './tools';\nexport const TOOLS = ALL.filter((t) => t.id !== 'b');",
      'src/components/RelatedTools.astro': BASE['src/components/RelatedTools.astro'].replace(
        "import { TOOLS, type ToolId } from '../data/tools';",
        "import type { ToolId } from '../data/tools';\nimport { TOOLS } from '../data/available';",
      ),
    });
    expect(groupsOf(tree(odd)).use.get('a')?.keys).toBeNull();
    expect(body(scope(artChange, odd))).toEqual(ALL);
  });

  it('「関連ツール」パネルが、一覧を自分の中で加工するなら、一覧も図柄も全体で数える', () => {
    // 加工した一覧で選ぶと、パネルに出るカードと relatedOf(一覧, ページ) が違う
    const rel = BASE['src/components/RelatedTools.astro'];
    for (const odd of [
      rel.replace('relatedOf(TOOLS, current)', "relatedOf(TOOLS.filter((t) => t.id !== 'b'), current)"),
      rel.replace('const list = relatedOf(TOOLS, current);', 'const list = relatedOf(TOOLS, current).reverse();'),
      rel.replace('const list = relatedOf(TOOLS, current);', 'const list = relatedOf(TOOLS, current);\nlist.sort();'),
      rel.replace('{list.map((t) => <ToolCard t={t} />)}', '{list.slice(1).map((t) => <ToolCard t={t} />)}'),
      rel.replace('{list.map((t) => <ToolCard t={t} />)}', '{TOOLS.map((t) => <ToolCard t={t} />)}'),
      rel.replace('</div>', '<ToolCard t={TOOLS[0]} /></div>'),
      rel.replace(
        'const { current } = Astro.props;',
        "const { current: id } = Astro.props;\nconst current = id === 'a' ? 'b' : id;",
      ),
      rel.replace(
        "import { TOOLS, type ToolId } from '../data/tools';",
        "import { TOOLS, type ToolId } from '../data/available';",
      ),
      // 選び方かカードの部品を、別のファイルから同じ名前で読む
      rel.replace("from '@lib/page/related'", "from '../data/available'"),
      rel.replace("import ToolCard from './ToolCard.astro';", "import ToolCard from './MoreCard.astro';"),
      // カードの部品を、別名の指定でも読む
      rel
        .replace(
          "import ToolCard from './ToolCard.astro';",
          "import ToolCard from './ToolCard.astro';\nimport Card from '@components/ToolCard.astro';",
        )
        .replace('</div>', '<Card /></div>'),
      // 分割代入の前に props を書き換える
      rel.replace('const { current } = Astro.props;', "Astro.props.current = 'b';\nconst { current } = Astro.props;"),
      // 別名でカードを足す
      rel
        .replace(
          "import ToolCard from './ToolCard.astro';",
          "import ToolCard from './ToolCard.astro';\nimport * as data from '../data/tools';",
        )
        .replace('</div>', '<ToolCard t={data.TOOLS[0]} /></div>'),
      rel
        .replace('const list =', 'const Pick = ToolCard;\nconst list =')
        .replace('</div>', '<Pick t={list[0]} /></div>'),
      // 出すかどうかを式で決める
      rel.replace(
        '{list.map((t) => <ToolCard t={t} />)}',
        "{current !== 'a' && <p>{list.map((t) => <ToolCard t={t} />)}</p>}",
      ),
      // 選び方を既定の import で読む
      rel.replace("import { relatedOf } from '@lib/page/related';", "import relatedOf from '@lib/page/related';"),
    ]) {
      const t = change({
        'src/data/available.ts':
          "export { TOOLS } from './tools';\nexport type ToolId = string;\nexport { relatedOf } from '../lib/page/related';",
        'src/components/MoreCard.astro': "---\nimport ToolCard from './ToolCard.astro';\n---\n<ToolCard />",
        'src/components/RelatedTools.astro': odd,
      });
      expect(groupsOf(tree(t)).use.get('a')?.relatedOk, odd).toBe(false);
      expect(body(scope(artChange, t)), odd).toEqual(ALL);
      expect(body(scope(edit('src/data/tools.ts', "t: 'f の名前'", "t: 'f の新しい名前'"), t)), odd).toEqual(ALL);
    }
  });

  it('「関連ツール」パネルが一覧を props で受け取るなら、一覧も図柄も全体で数える', () => {
    // パネルが一覧を読まなくなり、一覧を読む部品から消えても、関連ツールの順の変化を数え落とさない
    const odd = change({
      'src/components/RelatedTools.astro': BASE['src/components/RelatedTools.astro']
        .replace(
          "import { TOOLS, type ToolId } from '../data/tools';",
          "import type { Tool, ToolId } from '../data/tools';",
        )
        .replace('current: ToolId;', 'current: ToolId;\n  tools: readonly Tool[];')
        .replace('const { current } = Astro.props;', 'const { current, tools } = Astro.props;')
        .replace('relatedOf(TOOLS, current)', 'relatedOf(tools, current)'),
      'src/components/ToolLayout.astro': BASE['src/components/ToolLayout.astro'].replace(
        '<RelatedTools current={id} />',
        '<RelatedTools current={id} tools={TOOLS} />',
      ),
    });
    expect(groupsOf(tree(odd)).use.get('a')?.relatedOk).toBe(false);
    expect(body(scope(edit('src/data/tools.ts', "r: ['b', 'c', 'd', 'e']", "r: ['c', 'b', 'd', 'e']"), odd))).toEqual(
      ALL,
    );
    expect(body(scope(artChange, odd))).toEqual(ALL);
  });

  it('ツールのページのレイアウトが、「関連ツール」パネルにページの id のほかを渡すなら、一覧も図柄も全体で数える', () => {
    const layout = BASE['src/components/ToolLayout.astro'];
    for (const odd of [
      layout.replace('<RelatedTools current={id} />', "<RelatedTools current={id === 'a' ? 'b' : id} />"),
      layout.replace('<RelatedTools current={id} />', '<RelatedTools current={id} /><RelatedTools current="b" />'),
      // 式の中に置くと、出すかどうかや渡す id が変わる
      layout.replace('<RelatedTools current={id} />', '{tool.c !== "X" && <RelatedTools current={id} />}'),
      layout.replace('<RelatedTools current={id} />', '{tool.r.slice(-1).map((id) => <RelatedTools current={id} />)}'),
      // 同じ部品を別の名前でも読む
      layout
        .replace(
          "import RelatedTools from '@components/RelatedTools.astro';",
          "import RelatedTools, { default as More } from '@components/RelatedTools.astro';",
        )
        .replace('<RelatedTools current={id} />', '<RelatedTools current={id} /><More current="b" />'),
      // 同じ部品を、相対の指定でも読む
      layout
        .replace(
          "import RelatedTools from '@components/RelatedTools.astro';",
          "import RelatedTools from '@components/RelatedTools.astro';\nimport More from './RelatedTools.astro';",
        )
        .replace('<RelatedTools current={id} />', '<RelatedTools current={id} /><More current="b" />'),
      // 式の中の文字列にある '}' で、式の外と取り違えない
      layout.replace('<RelatedTools current={id} />', "{!tool.k.includes('}') && <RelatedTools current={id} />}"),
      layout.replace('const { id } = Astro.props;', "let { id } = Astro.props;\nid = 'b';"),
      layout.replace(
        'const { id } = Astro.props;',
        "const { id: given } = Astro.props;\nconst id = given === 'a' ? 'b' : given;",
      ),
      layout.replace(
        "import RelatedTools from '@components/RelatedTools.astro';",
        "import RelatedTools from '@components/Wrap.astro';",
      ),
    ]) {
      const t = change({
        'src/components/Wrap.astro':
          '---\nimport RelatedTools from \'./RelatedTools.astro\';\n---\n<RelatedTools current="b" />',
        'src/components/ToolLayout.astro': odd,
      });
      expect(groupsOf(tree(t)).use.get('a')?.relatedOk, odd).toBe(false);
      expect(body(scope(artChange, t)), odd).toEqual(ALL);
      expect(body(scope(edit('src/data/tools.ts', "t: 'f の名前'", "t: 'f の新しい名前'"), t)), odd).toEqual(ALL);
    }
  });

  it('「関連ツール」パネルの形の検査は、それぞれ 1 つだけを崩しても読まない', () => {
    // ほかの検査に頼らず、それぞれの検査が機能することを確認する（ここで足すものは、ほかの場所では使わない）
    const rel = BASE['src/components/RelatedTools.astro'];
    expect(relatedToolsSpec(rel)).not.toBeNull();
    const card = "import ToolCard from './ToolCard.astro';";
    for (const odd of [
      rel.replace(card, `${card}\nimport * as data from '../data/tools';`),
      rel.replace('const list =', 'const Pick = ToolCard;\nconst list ='),
      rel.replace(card, "import ToolCard, { default as Card } from './ToolCard.astro';"),
      rel.replace('const { current } = Astro.props;', 'const { current } = Astro.props;\nconst url = Astro.url;'),
    ])
      expect(relatedToolsSpec(odd), odd).toBeNull();
  });

  it('このリポジトリの「関連ツール」パネルは、relatedOf(一覧, current) をそのまま出す形と読める', () => {
    const text = readFileSync(new URL('../../src/components/RelatedTools.astro', import.meta.url), 'utf8');
    expect(relatedToolsSpec(text)).toMatchObject({
      tools: '../data/tools',
      related: '@lib/page/related',
      card: './ToolCard.astro',
    });
    const layout = readFileSync(new URL('../../src/components/ToolLayout.astro', import.meta.url), 'utf8');
    expect(layoutRelatedSpec(layout)?.spec).toBe('@components/RelatedTools.astro');
    expect(groupsOf(tree(BASE)).use.get('a')?.relatedOk).toBe(true);
  });

  it('一覧と図柄の索引を let・var で宣言するか、中身を書き換えるなら読まない', () => {
    expect(readTools(toolsTs().replace('const LIST', 'let LIST'))).toBeNull();
    expect(readTools(toolsTs(ITEMS, 'export let TOOLS: readonly Tool[] = LIST;'))).toBeNull();
    expect(readTools(toolsTs().replace('export const CATS', 'export var CATS'))).toBeNull();
    expect(readTools(`${toolsTs()}LIST.push({ id: 'g' });\n`)).toBeNull();
    expect(readTools(`${toolsTs()}TOOLS.sort();\n`)).toBeNull();
    expect(readArtIndex(cardArtTs().replace('const ARTS', 'let ARTS'))).toBeNull();
  });

  it('関連ツールの選び方が、いま動いているものと違うバージョンでは絞らない', () => {
    expect(groupsOf(tree(BASE), { related: REAL_RELATED }).tools).not.toBeNull();
    expect(groupsOf(tree(BASE), { related: `${REAL_RELATED}\n// 別の版` }).tools).toBeNull();
    expect(groupsOf(tree(BASE), { related: `${REAL_RELATED}\n// 別の版` }).arts).toBeNull();
  });
});

describe('このリポジトリの一覧と図柄の索引', () => {
  const tools = readTools(readFileSync(new URL('../../src/data/tools.ts', import.meta.url), 'utf8'));
  const arts = readArtIndex(readFileSync(new URL('../../src/data/card-art.ts', import.meta.url), 'utf8'));

  it('一覧を構文で読めて、中身がビルドの一覧と同じ', () => {
    expect(tools?.items).toEqual(TOOLS.map((t) => ({ ...t, r: [...t.r] })));
  });

  it('図柄の索引を構文で読めて、キーがビルドの索引と同じ', () => {
    expect([...(arts?.specs.keys() ?? [])].sort()).toEqual(Object.keys(ART).sort());
  });
});
