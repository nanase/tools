// biome-ignore-all lint/suspicious/noTemplateCurlyInString: コードの中のテンプレート文字列を、文字のまま試す
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { publicRefs, publicTops } from '../../scripts/local-checks-public';
import {
  BEGIN,
  END,
  formatBlock,
  layoutJobs,
  mergeRecords,
  parseBlock,
  replaceBlock,
  toRuns,
  unmet,
  verify,
} from '../../scripts/local-checks-record';
import {
  allowFingerprint,
  astroSpecs,
  changedConditions,
  cssSpecs,
  DEFAULT_WIDTHS,
  describePages,
  directPages,
  explainScope,
  groupsOf,
  type Need,
  pageHashes,
  scopeOf,
  type Tree,
  tsSpecs,
  UNITS,
  widthsAround,
} from '../../scripts/local-checks-scope';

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

const ALLOW = `import type { Kind } from './layout-page';
export const ALLOW: Allow[] = [
  { page: '*', selector: '.thm', why: '全体' },
  { page: 'a', selector: '.x', why: 'a の' },
  { page: 'b', selector: '.y', why: 'b の' },
];
`;
const BREAKPOINTS = `export const BREAKPOINTS = {
  '--pc': '(min-width:1000px)',
  '--max-620': '(max-width:620px)',
} as const;
`;

/** ページ a・b・index と、共通の部品・ビルドの設定・崩れの検査の道具を持つ小さなリポジトリ */
const BASE: Record<string, string> = {
  'package.json': JSON.stringify({
    scripts: { build: 'astro build', test: 'vitest' },
    devDependencies: { astro: '1' },
  }),
  'bun.lock': 'lock 1',
  'tsconfig.json': '{"compilerOptions":{"paths":{"@lib/*":["./src/lib/*"],"@components/*":["./src/components/*"]}}}',
  'README.md': '# readme',
  'astro.config.ts': "import { breakpoints } from './scripts/postcss-breakpoints';\nexport default breakpoints;",
  'scripts/postcss-breakpoints.ts':
    "import { BREAKPOINTS } from '../src/lib/ui/breakpoints';\nexport const breakpoints = BREAKPOINTS;",
  'scripts/node.ts': 'export {};',
  'scripts/layout.ts': "import { ALLOW } from './layout-allow';\nconsole.log(ALLOW);",
  'scripts/layout-page.ts': 'export type Kind = string;',
  'scripts/layout-allow.ts': ALLOW,
  'scripts/other.ts': 'export {};',
  'src/lib/ui/breakpoints.ts': BREAKPOINTS,
  'src/layouts/SiteLayout.astro': "---\nimport '../styles/site.css';\n---\n<slot />",
  'src/styles/site.css': '.x{color:red}',
  'src/components/Panel.astro': '<div class="panel"><slot /></div>',
  'src/lib/num/types.ts': 'export interface P { x: number }',
  'src/lib/num/clamp.ts': "import type { P } from './types';\nexport const clamp = (p: P) => p.x;",
  'src/pages/index.astro': "---\nimport SiteLayout from '../layouts/SiteLayout.astro';\n---\n<SiteLayout />",
  'src/pages/a.astro':
    "---\nimport SiteLayout from '../layouts/SiteLayout.astro';\nimport Panel from '@components/Panel.astro';\nimport '../tools/a/style.css';\n---\n<SiteLayout><Panel /></SiteLayout>\n<script>\n  import '../tools/a/client';\n</script>",
  'src/pages/b.astro':
    "---\nimport SiteLayout from '../layouts/SiteLayout.astro';\nimport Panel from '@components/Panel.astro';\n---\n<SiteLayout><Panel /></SiteLayout>\n<script>\n  import '../tools/b/client';\n</script>",
  'src/pages/b/data/[x].json.ts': "import { DATA } from '../../../tools/b/data';\nexport const GET = () => DATA;",
  'src/pages/menu.json.ts': "import { M } from '../data/menu';\nexport const GET = () => M;",
  'src/data/menu.ts': 'export const M = 1;',
  'src/pages/menu-art.json.ts':
    "import { ART } from '../data/art';\nimport { CARD } from '../data/card';\nexport const GET = () => [ART, CARD];",
  'src/data/art.ts': 'export const ART = 1;',
  'src/data/card.ts': 'export const CARD = 1;',
  'src/tools/a/style.css': '.a{color:red}\n@media (--max-620){.a{color:blue}}',
  'src/tools/a/client.ts':
    "import { clamp } from '@lib/num/clamp';\nnew Worker(new URL('./worker.ts', import.meta.url));\nclamp({ x: 1 });",
  'src/tools/a/worker.ts': 'postMessage(1);',
  'src/tools/a/SOURCES.md': '# 出典',
  'src/tools/a/raw.csv': '1,2',
  'src/tools/b/client.ts':
    "import { clamp } from '@lib/num/clamp';\nimport { CARD } from '../../data/card';\nclamp({ x: 2 });\nCARD;",
  'src/tools/b/data.ts': 'export const DATA = 1;',
  'src/stray.ts': 'export const STRAY = 1;',
  'public/b/map.png': 'png',
  'test/a.test.ts': 'test',
  '.github/workflows/ci.yml': 'name: CI',
};
const change = (files: Record<string, string | null>): Record<string, string> => {
  const out = { ...BASE };
  for (const [k, v] of Object.entries(files))
    if (v === null) delete out[k];
    else out[k] = v;
  return out;
};
const scope = (files: Record<string, string | null>): Map<string, Need> => scopeOf(tree(BASE), tree(change(files)));
const pagesIn = (m: Map<string, Need>): string[] => [...m.keys()].sort();
const ALL = ['a', 'b', 'index'];
const DEF = [...DEFAULT_WIDTHS];

describe('読む先', () => {
  it('TypeScript の import・export・import()・Worker の URL・import.meta.glob を拾い、型だけの読み込みに印を付ける', () => {
    const code = `
      import a from './a';
      import type { T } from './t';
      import { type U, v } from './v';
      export * from './e';
      export type { W } from './w';
      const m = await import('./m');
      new Worker(new URL('./worker.ts', import.meta.url));
      new URL('./not-module.ts', location.href);
      const g = import.meta.glob(['@lib/arts/*.ts', '../tools/*/card-*.ts']);
      const s = import.meta.glob('./one/*.ts');
    `;
    expect(tsSpecs(code)).toEqual([
      { spec: './a' },
      { spec: './t', type: true },
      { spec: './v' },
      { spec: './e' },
      { spec: './w', type: true },
      { spec: './m' },
      { spec: './worker.ts' },
      { spec: '@lib/arts/*.ts', glob: true },
      { spec: '../tools/*/card-*.ts', glob: true },
      { spec: './one/*.ts', glob: true },
    ]);
  });

  it('.astro はフロントマターと属性のない script を見て、コメントの中は見ない', () => {
    const text =
      "---\nimport A from './A.astro';\n---\n<!-- <script>import './no';</script> -->\n<script>import './yes';</script>\n<script is:inline>import './inline';</script>";
    expect(astroSpecs(text).map((s) => s.spec)).toEqual(['./A.astro', './yes']);
  });

  it('CSS は @import と url() のファイルを拾い、data: や #id は拾わない。同じフォルダの x.css は ./x.css にする', () => {
    const css = `@import './base.css';\n@import url("x.css");\n/* @import './no.css'; */\n.a{background:URL(./img.png)}\n.b{fill:url(#g)}\n.c{background:url("data:image/svg+xml,%3Csvg")}\n.d{background:url(same.png)}\n.e{background:url(/tools/abs.png)}`;
    expect(cssSpecs(css).map((s) => s.spec)).toEqual(['./base.css', './x.css', './img.png', './same.png']);
  });
});

const ALL_PAGES = ['a', 'b', 'index'];

describe('下の階層のページ', () => {
  /** a の下の old。部品は a のフォルダの中に置く */
  const SUB = {
    'src/pages/a/old.astro': "<p>old</p>\n<script>\n  import '../../tools/a/old/client';\n</script>",
    'src/pages/a/old/data.json.ts': 'export const GET = () => 1;',
    'src/pages/a/old.json.ts': 'export const GET = () => 1;',
    'src/pages/a/list.json.ts': 'export const GET = () => 1;',
    'src/tools/a/old/client.ts': "import { clamp } from '@lib/num/clamp';\nclamp({ x: 3 });",
    'src/tools/a/old/raw.csv': '1,2',
  };
  const from = change(SUB);
  const edit = (files: Record<string, string>) => scopeOf(tree(from), tree({ ...from, ...files }));

  it('ページに数え、ファイルは一番近いページに入れる', () => {
    const g = groupsOf(tree(from));
    expect(g.pages).toEqual(['a', 'a/old', 'b', 'index']);
    expect(g.own.get('a/old')).toContain('src/pages/a/old.astro');
    expect(g.own.get('a/old')).toContain('src/pages/a/old/data.json.ts');
    expect(g.own.get('a/old')).toContain('src/pages/a/old.json.ts');
    expect(g.own.get('a/old')).toContain('src/tools/a/old/client.ts');
    expect(g.own.get('a')).toContain('src/pages/a/list.json.ts');
    expect(g.own.get('a')).not.toContain('src/pages/a/old.astro');
    expect(g.own.get('a')).not.toContain('src/tools/a/old/client.ts');
  });

  it('どこからもたどれないファイルは、そのフォルダを使うページのどれにも入れる', () => {
    const g = groupsOf(tree(from));
    for (const p of ['a', 'a/old']) expect(g.own.get(p), p).toContain('src/tools/a/old/raw.csv');
    expect(g.own.get('b')).not.toContain('src/tools/a/old/raw.csv');
    expect(g.unreached).toEqual(['src/stray.ts']);
  });

  it('足すと新しいページとして範囲に入り、変えるとそのページだけが範囲に入る', () => {
    expect(scope(SUB).get('a/old')?.why).toBeNull();
    expect(pagesIn(edit({ 'src/pages/a/old.astro': `${SUB['src/pages/a/old.astro']}<p>new</p>` }))).toEqual(['a/old']);
    expect(pagesIn(edit({ 'src/tools/a/old/client.ts': 'export {};' }))).toEqual(['a/old']);
    expect(pagesIn(edit({ 'src/tools/a/worker.ts': 'postMessage(2);' }))).toEqual(['a']);
    const shared = { 'src/lib/num/clamp.ts': `${BASE['src/lib/num/clamp.ts']}\n1;` };
    expect(pagesIn(edit(shared))).toEqual(['a', 'a/old', 'b']);
  });

  it('自分の部品の変更は、直接の変更に数える', () => {
    const [b, h] = [tree(from), tree({ ...from, 'src/tools/a/old/client.ts': 'export {};' })];
    expect([...directPages(b, h, scopeOf(b, h), [groupsOf(b), groupsOf(h)])]).toEqual(['a/old']);
  });
});

describe('ページとファイルの対応', () => {
  const g = groupsOf(tree(BASE));

  it('ページの import をたどる。Worker と別名と src/pages/<ページ>/ の出力も入る', () => {
    expect([...(g.own.get('a') ?? [])].sort()).toEqual([
      'src/components/Panel.astro',
      'src/layouts/SiteLayout.astro',
      'src/lib/num/clamp.ts',
      'src/pages/a.astro',
      'src/styles/site.css',
      'src/tools/a/client.ts',
      'src/tools/a/raw.csv',
      'src/tools/a/style.css',
      'src/tools/a/worker.ts',
    ]);
    expect(g.own.get('b')).toContain('src/tools/b/data.ts');
    expect(g.own.get('b')).toContain('src/pages/b/data/[x].json.ts');
  });

  it('全ページに効くもの: 設定・ビルドと崩れの検査の道具からたどったもの・どのページも指さない public・ページ以外の出力・たどれない src', () => {
    // 全ページが読むレイアウトは、ページごとの側に入る
    expect(g.own.get('index')).toContain('src/layouts/SiteLayout.astro');
    expect([...g.global].sort()).toEqual([
      'astro.config.ts',
      'bun.lock',
      'package.json',
      'public/b/map.png',
      'scripts/layout-allow.ts',
      'scripts/layout.ts',
      'scripts/node.ts',
      'scripts/postcss-breakpoints.ts',
      'src/data/menu.ts',
      'src/lib/ui/breakpoints.ts',
      'src/pages/menu.json.ts',
      'src/stray.ts',
      'tsconfig.json',
    ]);
    expect(g.unreached).toEqual(['src/stray.ts']);
  });

  it('メニューの図柄の出力からたどったものはメニューに入り、ページが読むもの（card）は本文にも入る', () => {
    expect([...g.menu].sort()).toEqual(['src/data/art.ts', 'src/data/card.ts', 'src/pages/menu-art.json.ts']);
    expect(g.own.get('b')).toContain('src/data/card.ts');
    for (const p of ALL_PAGES) expect(g.own.get(p)?.has('src/data/art.ts'), p).toBe(false);
  });

  it('型だけで読むファイルと文書は、どこにも入らない', () => {
    const every = new Set([...g.global, ...[...g.own.values()].flatMap((s) => [...s])]);
    expect(every.has('src/lib/num/types.ts')).toBe(false);
    expect(every.has('src/tools/a/SOURCES.md')).toBe(false);
    expect(every.has('scripts/layout-page.ts')).toBe(false);
  });

  it('同じ道筋で中身の違う 2 つの木を続けて読んでも、読む先と指す素材を取り違えない', () => {
    const other = tree(
      change({
        'src/tools/a/client.ts': "import { EXTRA } from '@lib/extra';\nfetch('b/map.png');\nEXTRA;",
        'src/lib/extra.ts': 'export const EXTRA = 1;',
      }),
    );
    const reads = (t: Tree) => {
      const own = groupsOf(t).own.get('a');
      return ['src/lib/num/clamp.ts', 'src/lib/num/clamp/index.ts', 'src/lib/extra.ts', 'public/b/map.png'].filter(
        (f) => own?.has(f),
      );
    };
    const base = tree(BASE);
    expect(reads(base)).toEqual(['src/lib/num/clamp.ts']);
    expect(reads(other)).toEqual(['src/lib/extra.ts', 'public/b/map.png']);
    // 読み込む側が同じ中身でも、先のファイルの置き場所が違えば、その木のファイルを読む
    const moved = tree(
      change({ 'src/lib/num/clamp.ts': null, 'src/lib/num/clamp/index.ts': 'export const clamp = 1;' }),
    );
    expect(reads(moved)).toEqual(['src/lib/num/clamp/index.ts']);
    expect(reads(base)).toEqual(['src/lib/num/clamp.ts']);
  });
});

describe('部品の見本（src/gallery/）', () => {
  const withGallery = change({
    'src/gallery/index.astro':
      "---\nimport Panel from '@components/Panel.astro';\n---\n<Panel />\n<script>\n  import './client';\n</script>",
    'src/gallery/client.ts':
      "import { ONLY } from '@lib/ui/only';\nimport { clamp } from '@lib/num/clamp';\nONLY;\nclamp;",
    'src/lib/ui/only.ts': 'export const ONLY = 1;',
  });

  it('見本と、見本からだけたどれるファイルは、どこにも入らず、たどれないファイルにも数えない', () => {
    const gg = groupsOf(tree(withGallery));
    const every = new Set([...gg.global, ...[...gg.own.values()].flatMap((s) => [...s])]);
    for (const f of ['src/gallery/index.astro', 'src/gallery/client.ts', 'src/lib/ui/only.ts'])
      expect(every.has(f), f).toBe(false);
    expect(gg.unreached).toEqual(['src/stray.ts']);
  });

  it('ページのフォルダのたどれないファイルは、見本が読んでいてもそのページに入る', () => {
    const gg = groupsOf(
      tree(
        change({
          ...withGallery,
          'src/gallery/client.ts': "import RAW from '../tools/a/raw.csv?raw';\nRAW;",
          'src/tools/a/raw.csv': '1,2',
        }),
      ),
    );
    expect(gg.own.get('a')?.has('src/tools/a/raw.csv')).toBe(true);
  });

  it('見本だけを変えても範囲は空。ページも読むファイルを変えれば、読むページが入る', () => {
    const base = tree(withGallery);
    const edit = (files: Record<string, string>) => scopeOf(base, tree({ ...withGallery, ...files }));
    expect(
      edit({
        'src/gallery/index.astro':
          "---\nimport Panel from '@components/Panel.astro';\n---\n<Panel /><Panel />\n<script>\n  import './client';\n</script>",
        'src/lib/ui/only.ts': 'export const ONLY = 2;',
      }).size,
    ).toBe(0);
    expect(
      [
        ...edit({
          'src/lib/num/clamp.ts': "import type { P } from './types';\nexport const clamp = (p: P) => p.x + 1;",
        }).keys(),
      ].sort(),
    ).toEqual(['a', 'b']);
  });
});

describe('public/ の素材', () => {
  const TOPS = ['moon', 'photos', 'solar', 'solar-eclipse'];
  const refs = (path: string, text: string) => {
    const r = publicRefs(path, text, TOPS);
    return { dirs: [...r.dirs].sort(), any: r.any };
  };

  it('public/ の直下のフォルダの名前を集める', () => {
    expect(
      publicTops(['public/favicon.ico', 'public/moon/a.jpg', 'public/photos/halo/b.jpg', 'src/tools/x/a.ts']),
    ).toEqual(['moon', 'photos']);
  });

  it('文字列とテンプレート文字列の、フォルダの名前のすぐ後に / が続くものを拾う', () => {
    const code = [
      "const a = 'moon/color8.jpg';",
      'const b = `${BASE}solar/${file}.webp`;',
      'const c = `${import.meta.env.BASE_URL}photos/halo/${id}.jpg`;',
    ].join('\n');
    expect(refs('x.ts', code)).toEqual({ dirs: ['moon/', 'photos/halo/', 'solar/'], any: false });
    expect(refs('x.ts', "fetch('/tools/solar-eclipse/land110.json')")).toEqual({
      dirs: ['solar-eclipse/'],
      any: false,
    });
  });

  it('フォルダの名前だけを入れた変数も、そのフォルダを指すとみなす', () => {
    expect(refs('x.ts', "const DIR = 'moon';\nload(`${DIR}/a.png`);").dirs).toEqual(['moon/']);
  });

  it('import の指定・コメント・名前の一部・ページへのリンクは拾わない', () => {
    const code = [
      "import { a } from '../moon/model';",
      "export { b } from '../solar/vsop';",
      "const c = await import('../photos/x');",
      '// public/moon/color8.jpg',
      "const d = ['x-moon/a', 'moon', 'moonlight/a'];",
      'const e = `<a href="../moon/">月</a>`;',
      'const f = `${BASE}${id}/`;',
      'const g = `<a href="${BASE}moon/">月</a>`;',
    ].join('\n');
    expect(refs('x.ts', code)).toEqual({ dirs: [], any: false });
    expect(refs('x.astro', '<!-- moon/a.jpg --><p><a class="r" href="../moon/">月</a></p>')).toEqual({
      dirs: [],
      any: false,
    });
  });

  it('.astro のテンプレート・script・style と、CSS と、データの中も見る', () => {
    const img = '<img src={`${base}moon/a.jpg`}>';
    expect(refs('x.astro', `---\nconst a = 'solar/a.webp';\n---\n${img}`).dirs).toEqual(['moon/', 'solar/']);
    expect(refs('x.astro', "<script is:inline>fetch('photos/a')</script>").dirs).toEqual(['photos/']);
    expect(refs('x.css', '/* solar/a */ .a{background:url(/tools/moon/a.jpg)}').dirs).toEqual(['moon/']);
    expect(refs('x.json', '{"img":"moon/a.jpg"}').dirs).toEqual(['moon/']);
  });

  it('フォルダの名前が文字列に出ない読み方は、どのフォルダも指しうるとみなす', () => {
    for (const code of [
      'fetch(`${BASE}${dir}/a.png`)',
      'fetch(`${import.meta.env.BASE_URL}${dir}/${file}`)',
      "fetch(base + dir + '/' + file)",
      'fetch(`/tools/${dir}/a.png`)',
      'fetch(`/${dir}/a.png`)',
      'img.src = `/${dir}/a.png`',
      'const root = import.meta.env.BASE_URL; fetch(`${root}${dir}/a.png`)',
      'const root = import.meta.env.BASE_URL.replace(/x/, ""); fetch(`${root}/${dir}/a.png`)',
      'fetch(`${base}photos-${kind}/a.png`)',
      'fetch(`${base}/${dir}/a.png`)',
      'fetch(`${el.dataset.base!}${dir}/a.png`)',
      'new URL(`${dir}/a.png`, base)',
      "readFileSync(join(process.cwd(), 'public', dir, 'a.png'))",
      'readFileSync(`public/${dir}/a.png`)',
    ])
      expect(refs('x.ts', code).any, code).toBe(true);
    expect(refs('x.astro', '<img src={`${base}${dir}/a.png`}>').any).toBe(true);
    expect(refs('x.astro', "<img src={base + dir + '/a.png'}>").any).toBe(true);
    const vars = '<script define:vars={{ root }}>fetch(`${root}${dir}/a.png`)</script>';
    expect(refs('x.astro', `---\nconst root = import.meta.env.BASE_URL;\n---\n${vars}`).any).toBe(true);
    // リポジトリの src/tools/ と、フォルダからファイルまでを 1 つの変数に入れたもの（フォルダの名前は変数の中身に出る）は当たらない
    expect(refs('x.ts', 'const d = `src/tools/${tool}/scores`;').any).toBe(false);
    expect(refs('x.ts', 'image(base + TEX.moon)').any).toBe(false);
  });

  const CLIENT = BASE['src/tools/a/client.ts'];
  const EDITED = {
    // ページ a だけが one/ を、a と b が共通のモジュールを通して two/ を読む。lost/ はどこも指さない
    'src/tools/a/client.ts': `import { two } from '@lib/two';\n${CLIENT}\ntwo('x');\nfetch('one/x.png');`,
    'src/tools/b/client.ts': `import { two } from '@lib/two';\n${BASE['src/tools/b/client.ts']}\ntwo('y');`,
    'src/lib/two.ts': 'export const two = (id: string) => fetch(`${BASE}two/deep/${id}.png`);',
    'public/one/x.png': '1',
    'public/two/deep/x.png': '2',
    'public/two/other.png': '2',
    'public/lost/x.png': '3',
  };
  const from = change(EDITED);
  /** from から files を変えたときの範囲のページ */
  const moved = (files: Record<string, string | null>, base = from) => {
    const to = { ...base };
    for (const [k, v] of Object.entries(files))
      if (v === null) delete to[k];
      else to[k] = v;
    return pagesIn(scopeOf(tree(base), tree(to)));
  };

  it('1 ページだけが指すフォルダは、足す・変える・消すのどれでもそのページだけ', () => {
    expect(moved({ 'public/one/y.png': 'new' })).toEqual(['a']);
    expect(moved({ 'public/one/x.png': '1b' })).toEqual(['a']);
    expect(moved({ 'public/one/x.png': null })).toEqual(['a']);
  });

  it('複数のページが指すフォルダは、共通のモジュールを通すものも含めて、指すページすべて', () => {
    expect(moved({ 'public/two/deep/y.png': 'new' })).toEqual(['a', 'b']);
  });

  it('どのページも指さないフォルダと、指しているのが隣のフォルダだけのファイルと、直下のファイルは全ページ', () => {
    expect(moved({ 'public/lost/x.png': '3b' })).toEqual(ALL);
    expect(moved({ 'public/two/other.png': '2b' })).toEqual(ALL);
    expect(moved({ 'public/new/x.png': 'new' })).toEqual(ALL);
    expect(moved({ 'public/favicon.svg': 'new' })).toEqual(ALL);
  });

  it('ほかの素材を読みうる HTML・CSS・JS は、ページが指すフォルダにあっても全ページ', () => {
    expect(moved({ 'public/one/x.css': '.a{}' })).toEqual(ALL);
  });

  it('全ページに効くファイルが指すフォルダは全ページ', () => {
    const g = change({ ...EDITED, 'src/data/menu.ts': "export const M = 'one/x.png';" });
    expect(moved({ 'public/one/x.png': '1b' }, g)).toEqual(ALL);
  });

  it('メニューの図柄の出力だけが指すフォルダは、一覧のない木では全ページのメニューだけ', () => {
    const m = change({ ...EDITED, 'src/data/art.ts': "export const ART = 'lost/x.png';" });
    const s = scopeOf(tree(m), tree({ ...m, 'public/lost/x.png': '3b' }));
    expect(pagesIn(s)).toEqual(ALL);
    for (const [p, n] of s) expect(Object.keys(n.units), p).toEqual(['menu']);
  });

  it('どのフォルダを指すか読めないページは、すべてのフォルダの変更で範囲に入る。指したことにはしない', () => {
    const u = change({
      ...EDITED,
      'src/pages/index.astro': `${BASE['src/pages/index.astro']}<img src={base + dir + '/x.png'}>`,
    });
    expect(moved({ 'public/one/x.png': '1b' }, u)).toEqual(['a', 'index']);
    expect(moved({ 'public/lost/x.png': '3b' }, u)).toEqual(ALL);
  });

  it('部品の見本だけが指すフォルダは、指していないものとして全ページ', () => {
    const v = change({ ...EDITED, 'src/gallery/Parts.astro': '<img src="lost/x.png">' });
    expect(moved({ 'public/lost/x.png': '3b' }, v)).toEqual(ALL);
  });
});

describe('範囲', () => {
  it('文書・テスト・CI の設定・どこからも読まない scripts だけの変更では空', () => {
    expect(
      scope({
        'README.md': '# 変更',
        'src/tools/a/SOURCES.md': '# 変更',
        'test/a.test.ts': 'changed',
        '.github/workflows/ci.yml': 'name: CI2',
        'scripts/other.ts': 'export const x = 1;',
        'src/lib/num/types.ts': 'export interface P { x: number; y?: number }',
      }).size,
    ).toBe(0);
  });

  it('ページの CSS・TS・Worker・ページのフォルダのデータの変更はそのページだけ', () => {
    expect(pagesIn(scope({ 'src/tools/a/style.css': '.a{color:green}\n@media (--max-620){.a{color:blue}}' }))).toEqual([
      'a',
    ]);
    expect(pagesIn(scope({ 'src/tools/a/worker.ts': 'postMessage(2);' }))).toEqual(['a']);
    expect(pagesIn(scope({ 'src/tools/a/raw.csv': '3,4' }))).toEqual(['a']);
    expect(pagesIn(scope({ 'src/tools/b/data.ts': 'export const DATA = 2;' }))).toEqual(['b']);
  });

  it('export … from だけで中継するファイルの先も、そのページに入る', () => {
    const files = {
      'src/tools/a/client.ts': "export { M } from '../../data/relay';",
      'src/data/relay.ts': "export { M } from './real-data';",
      'src/data/real-data.ts': 'export const M = 1;',
      'src/tools/b/client.ts': "import { M } from '../../data/real-data';\nconsole.log(M);",
    };
    const s = scopeOf(tree(change(files)), tree(change({ ...files, 'src/data/real-data.ts': 'export const M = 2;' })));
    expect(pagesIn(s)).toEqual(['a', 'b']);
  });

  it('ページが新しく読み始めた CSS の境目の前後の幅を足す', () => {
    const extra = {
      'src/styles/narrow.css': '@media (max-width:479px){.n{x:1}}',
      'src/pages/index.astro':
        "---\nimport SiteLayout from '../layouts/SiteLayout.astro';\nimport '../styles/narrow.css';\n---\n<SiteLayout />",
    };
    const base = change({
      'src/styles/narrow.css': extra['src/styles/narrow.css'],
      'src/pages/b.astro': `${BASE['src/pages/b.astro']}\n<script>import '../styles/narrow.css';</script>`,
    });
    expect(scopeOf(tree(base), tree({ ...base, ...extra })).get('index')?.widths).toEqual([
      '412t',
      '479',
      '480',
      '1000',
      '1280',
    ]);
  });

  it('ページのフォルダで補っていたファイルを import し始めたときも、境目の前後の幅を足す', () => {
    const narrow = { 'src/tools/a/narrow.css': '@media (max-width:479px){.n{x:1}}' };
    const base = change(narrow);
    const head = change({
      ...narrow,
      'src/pages/a.astro': `${BASE['src/pages/a.astro']}\n<script>import '../tools/a/narrow.css';</script>`,
    });
    expect(scopeOf(tree(base), tree(head)).get('a')?.widths).toEqual(['412t', '479', '480', '1000', '1280']);
    expect(scopeOf(tree(head), tree(base)).get('a')?.widths).toEqual(['412t', '479', '480', '1000', '1280']);
  });

  it('import し始めたファイルを同時に書き換えても、その中のすべての境目の前後の幅を足す', () => {
    const before = { 'src/tools/a/narrow.css': '@media (max-width:479px){.n{color:red}}' };
    const after = {
      'src/tools/a/narrow.css': '@media (max-width:479px){.n{color:blue}}',
      'src/pages/a.astro': `${BASE['src/pages/a.astro']}\n<script>import '../tools/a/narrow.css';</script>`,
    };
    expect(scopeOf(tree(change(before)), tree(change(after))).get('a')?.widths).toEqual([
      '412t',
      '479',
      '480',
      '1000',
      '1280',
    ]);
    expect(scopeOf(tree(change(after)), tree(change(before))).get('a')?.widths).toEqual([
      '412t',
      '479',
      '480',
      '1000',
      '1280',
    ]);
  });

  it('属性のある script（is:inline など）の import はたどらない', () => {
    expect(astroSpecs('<script is:inline>import "./x";</script><script type="module">import "./y";</script>')).toEqual(
      [],
    );
  });

  it('部品の変更は、それを読むページ', () => {
    expect(pagesIn(scope({ 'src/components/Panel.astro': '<section><slot /></section>' }))).toEqual(['a', 'b']);
  });

  it('共通の CSS・レイアウト・依存・ビルドの設定・崩れの検査の道具・どのページも指さない public の変更は全ページ', () => {
    const cases: Record<string, string>[] = [
      { 'src/styles/site.css': '.x{color:blue}' },
      { 'bun.lock': 'lock 2' },
      { 'package.json': JSON.stringify({ scripts: { build: 'astro build' }, devDependencies: { astro: '2' } }) },
      { 'astro.config.ts': 'export default 1;' },
      { 'scripts/layout.ts': 'console.log(2);' },
      { 'public/b/map.png': 'png2' },
      { 'src/stray.ts': 'export const STRAY = 2;' },
    ];
    for (const files of cases) expect(pagesIn(scope(files)), JSON.stringify(Object.keys(files))).toEqual(ALL);
  });

  it('共有の画像は画面に出ないので、変えても足しても範囲に入らない', () => {
    expect(scope({ 'public/og.png': 'png', 'public/og/a.png': 'png' }).size).toBe(0);
    expect(pagesIn(scope({ 'public/ogre.png': 'png' }))).toEqual(ALL);
  });

  it('package.json の scripts は、build と layout のほかを変えても範囲に入らない', () => {
    const pkg = {
      scripts: { build: 'astro build', test: 'vitest run', 'local-checks': 'x' },
      devDependencies: { astro: '1' },
    };
    expect(scope({ 'package.json': JSON.stringify(pkg, null, 2) }).size).toBe(0);
    expect(scope({ 'package.json': JSON.stringify({ ...pkg, scripts: { build: 'astro build --x' } }) }).size).toBe(
      ALL.length,
    );
  });

  it('描画を省く一覧は、変えた項目のページだけ', () => {
    const layout = `${BASE['scripts/layout.ts']}\nimport { SKIP_DRAW } from './layout-skip-draw';\nconsole.log(SKIP_DRAW);`;
    const list = "export const SKIP_DRAW = ['a', 'b'] as const;";
    const before = change({ 'scripts/layout.ts': layout, 'scripts/layout-skip-draw.ts': list });
    const after = { ...before, 'scripts/layout-skip-draw.ts': "export const SKIP_DRAW = ['a'] as const;" };
    expect(pagesIn(scopeOf(tree(before), tree(after)))).toEqual(['b']);
  });

  it('許可リストは、変えた項目のページだけ。* の項目は全ページ', () => {
    expect(pagesIn(scope({ 'scripts/layout-allow.ts': ALLOW.replace("'.x', why", "'.x2', why") }))).toEqual(['a']);
    expect(pagesIn(scope({ 'scripts/layout-allow.ts': ALLOW.replace(/ {2}\{ page: 'b'.*\n/, '') }))).toEqual(['b']);
    expect(pagesIn(scope({ 'scripts/layout-allow.ts': ALLOW.replace("'.thm'", "'.thm2'") }))).toEqual(ALL);
    expect(
      pagesIn(
        scope({ 'scripts/layout-allow.ts': ALLOW.replace('];', "  { page: 'index', selector: '.z', why: '' },\n];") }),
      ),
    ).toEqual(['index']);
  });

  it('新しいページは入り、消したページは入らない', () => {
    expect(pagesIn(scope({ 'src/pages/c.astro': '<p>c</p>' }))).toEqual(['c']);
    const gone = {
      'src/pages/b.astro': null,
      'src/pages/b/data/[x].json.ts': null,
      'src/tools/b/client.ts': null,
      'src/tools/b/data.ts': null,
    };
    expect(pagesIn(scope(gone))).toEqual([]);
  });

  it('本文に効く変更では、本文とメニューの両方を調べ直す', () => {
    const s = scope({ 'src/tools/a/worker.ts': 'postMessage(2);' });
    expect(Object.keys(s.get('a')?.units ?? {})).toEqual(['normal', 'menu']);
    expect(s.get('a')?.why).toEqual({ normal: ['src/tools/a/worker.ts'], menu: [] });
  });

  it('メニューだけに効くファイルの変更は、一覧のない木では全ページのメニューだけ', () => {
    const s = scope({ 'src/data/art.ts': 'export const ART = 2;' });
    expect(pagesIn(s)).toEqual(ALL);
    for (const p of ALL) {
      expect(s.get(p)?.units.normal, p).toBeUndefined();
      expect(s.get(p)?.units.menu, p).toBeDefined();
      expect(s.get(p)?.why).toEqual({ normal: [], menu: ['src/data/art.ts'] });
    }
  });

  it('メニューとページの両方が読むファイルは、読むページは本文とメニュー、ほかのページはメニューだけ', () => {
    const s = scope({ 'src/data/card.ts': 'export const CARD = 2;' });
    expect(Object.keys(s.get('b')?.units ?? {})).toEqual(['normal', 'menu']);
    expect(s.get('a')?.units.normal).toBeUndefined();
    expect(s.get('index')?.units.normal).toBeUndefined();
    expect(explainScope(s, ALL)).toEqual(['a・index（メニューだけ）: src/data/card.ts', 'b: src/data/card.ts']);
  });

  it('メニューの図柄の出力が読み始めたファイルの境目の前後の幅を足す', () => {
    const s = scope({
      'src/pages/menu-art.json.ts':
        "import { ART } from '../data/art';\nimport { CARD } from '../data/card';\nimport '../tools/a/style.css';\nexport const GET = () => [ART, CARD];",
    });
    expect(s.get('index')?.units.normal).toBeUndefined();
    expect(s.get('index')?.widths).toEqual(['412t', '620', '621', '1000', '1280']);
  });

  it('範囲に入った理由は、同じファイルの組のページを 1 行にまとめ、新しいページを分けて出す', () => {
    const s = scope({
      'src/styles/site.css': '.x{color:blue}',
      'src/tools/a/worker.ts': 'postMessage(2);',
      'src/pages/c.astro': '<p>c</p>',
    });
    expect(explainScope(s, [...ALL, 'c'])).toEqual([
      'a・b・index: src/styles/site.css',
      'a: src/tools/a/worker.ts',
      '新しいページ: c',
    ]);
    // 全ページなら数で出す
    expect(explainScope(scope({ 'bun.lock': 'lock 2' }), ALL)).toEqual(['全 3 ページ: bun.lock']);
  });

  it('ほかのページに効く変更を main から取り込んでも、ページのハッシュは変わらない', () => {
    const before = pageHashes(tree(BASE));
    const after = pageHashes(tree(change({ 'src/tools/b/client.ts': 'export {};', 'README.md': 'x' })));
    expect(after.get('a')).toEqual(before.get('a'));
    expect(after.get('b')?.normal).not.toBe(before.get('b')?.normal);
    expect(after.get('b')?.menu).not.toBe(before.get('b')?.menu);
  });

  it('@media の境目を足し引きしたファイルを読むページに、境目の前後の幅を足す', () => {
    const s = scope({
      'src/tools/a/style.css': '.a{color:red}\n@media (--max-620){.a{color:blue}}\n@media (--pc){.a{margin:0}}',
    });
    expect(s.get('a')?.widths).toEqual(['412t', '999', '1000', '1280']);
    // 境目の中の規則を変えるだけなら、幅は足さない
    expect(
      scope({ 'src/tools/a/style.css': '.a{color:red}\n@media (--max-620){.a{color:green}}' }).get('a')?.widths,
    ).toEqual(DEF);
    // 境目の値を変えると、前と後の両方の前後
    expect(
      scope({ 'src/tools/a/style.css': '.a{color:red}\n@media (max-width:700px){.a{color:blue}}' }).get('a')?.widths,
    ).toEqual(['412t', '620', '621', '700', '701', '1000', '1280']);
  });

  it('境目の表を変えると全ページに、変えた境目の前後の幅を足す', () => {
    const s = scope({ 'src/lib/ui/breakpoints.ts': BREAKPOINTS.replace('620px', '640px') });
    expect(pagesIn(s)).toEqual(ALL);
    expect(s.get('index')?.widths).toEqual(['412t', '620', '621', '640', '641', '1000', '1280']);
  });
});

describe('境目の幅', () => {
  it('min は値の手前と値、max は値と次', () => {
    expect(widthsAround('min:1000')).toEqual(['999', '1000']);
    expect(widthsAround('max:620')).toEqual(['620', '621']);
    expect(widthsAround('max:999.98')).toEqual(['999', '1000']);
    expect(widthsAround('max:100')).toEqual([]);
  });

  it('名前の境目は表で値に直し、widthQuery も数える', () => {
    const t = new Map([['--pc', '(min-width:1000px)']]);
    expect(changedConditions('x.ts', '', "widthQuery('--pc')", t, t)).toEqual(['min:1000']);
    expect(changedConditions('x.css', '@media (--pc){.x{a:1}}', '@media (--pc){.x{a:2}}', t, t)).toEqual([]);
    expect(changedConditions('x.ts', null, "matchMedia('(max-width:559px)')", t, t)).toEqual(['max:559']);
    expect(changedConditions('x.css', '', '@MEDIA (MAX-WIDTH:640PX){.x{a:1}}', t, t)).toEqual(['max:640']);
  });

  it('コメントに入れた境目は数えない。消したのと同じに扱う', () => {
    const t = new Map<string, string>();
    const on = '@media (max-width:620px){.a{color:red}}';
    expect(changedConditions('x.css', on, `/* ${on} */`, t, t)).toEqual(['max:620']);
    expect(changedConditions('x.ts', '', "// matchMedia('(max-width:500px)')\nconst u = 'https://x';", t, t)).toEqual(
      [],
    );
  });

  it('コメントに似た文字の後ろの境目も数える', () => {
    const t = new Map([['--pc', '(min-width:1000px)']]);
    const css = '.x{background:url(//cdn.example/x)}@media (max-width:710px){.b{x:2}}';
    expect(changedConditions('x.css', '', css, t, t)).toEqual(['max:710']);
    const code = "import.meta.glob('./*.ts');\nwidthQuery('--pc');\n/* test */";
    expect(changedConditions('x.ts', '', code, t, t)).toEqual(['min:1000']);
  });

  it('入れ子の @media の境目も数える', () => {
    const t = new Map<string, string>();
    const css = '@media (min-width:500px){@media (max-width:710px){.b{color:red}}}';
    expect(changedConditions('x.css', '', css, t, t)).toEqual(['max:710', 'min:500']);
  });

  it('同じファイルの中で 2 つの規則の境目を入れ替えても、両方の境目を足す', () => {
    const t = new Map<string, string>();
    const before = '@media (max-width:620px){.a{x:1}}\n@media (max-width:720px){.b{x:1}}';
    const after = '@media (max-width:720px){.a{x:1}}\n@media (max-width:620px){.b{x:1}}';
    expect(changedConditions('x.css', before, after, t, t)).toEqual(['max:620', 'max:720']);
    // 最初のセレクタが同じでも、直下の規則の組が違えば見分ける
    const b2 = '@media (max-width:620px){.a{x:1}.b{x:1}}\n@media (max-width:720px){.a{x:2}.c{x:1}}';
    const a2 = '@media (max-width:720px){.a{x:1}.b{x:1}}\n@media (max-width:620px){.a{x:2}.c{x:1}}';
    expect(changedConditions('x.css', b2, a2, t, t)).toEqual(['max:620', 'max:720']);
  });

  it('境目の表で 2 つの名前の値を入れ替えると、両方の境目を足す', () => {
    const before = "export const BREAKPOINTS = { '--a': '(max-width:620px)', '--b': '(max-width:720px)' };";
    const after = "export const BREAKPOINTS = { '--a': '(max-width:720px)', '--b': '(max-width:620px)' };";
    const t = new Map<string, string>();
    expect(changedConditions('src/lib/ui/breakpoints.ts', before, after, t, t)).toEqual(['max:620', 'max:720']);
  });

  it('境目の表は構文木で読み、コメントの中の項目は数えず、二重引用符も読む', () => {
    const before =
      "export const BREAKPOINTS = {\n  '--pc': '(min-width:1000px)',\n  // '--pc': '(min-width:1200px)',\n} as const;";
    const after = before.replace("'(min-width:1000px)'", '"(min-width:1100px)"');
    const t = new Map<string, string>();
    expect(changedConditions('src/lib/ui/breakpoints.ts', before, after, t, t)).toEqual(['min:1000', 'min:1100']);
  });

  it('宣言だけを囲む入れ子の @media で、別の規則の境目を入れ替えても見分ける', () => {
    const t = new Map<string, string>();
    const before = '.a{@media (max-width:620px){color:red}}\n.b{@media (max-width:720px){color:blue}}';
    const after = '.a{@media (max-width:720px){color:red}}\n.b{@media (max-width:620px){color:blue}}';
    expect(changedConditions('x.css', before, after, t, t)).toEqual(['max:620', 'max:720']);
  });

  it('読めない CSS は、前後のどちらの境目も変わったとみなす', () => {
    const t = new Map<string, string>();
    const broken = '@media (max-width:620px){.a{color:red}';
    expect(changedConditions('x.css', broken, broken, t, t)).toEqual(['max:620']);
  });

  it('.astro の style と script の境目も数える', () => {
    const t = new Map<string, string>();
    const astro =
      "---\nconst q = '(max-width:480px)';\n---\n<style>@media (max-width:600px){.a{x:1}}</style>\n<script>matchMedia('(min-width:900px)');</script>";
    expect(changedConditions('x.astro', '', astro, t, t)).toEqual(['max:480', 'max:600', 'min:900']);
  });
});

describe('許可リストの指紋', () => {
  it('ほかのページの項目だけを除く', () => {
    const fa = allowFingerprint(ALLOW, 'a');
    expect(fa).toContain("'.thm'");
    expect(fa).toContain("'.x'");
    expect(fa).not.toContain("'.y'");
  });

  it('page が文字列でない項目があれば全体を返す', () => {
    const t = ALLOW.replace("page: 'b'", 'page: B');
    expect(allowFingerprint(t, 'a')).toBe(t);
  });
});

describe('記録', () => {
  const need = (hash: string, widths: string[] = DEF): Need => ({
    units: { normal: hash, menu: `${hash}m` },
    widths,
    why: null,
  });
  const menuNeed = (hash: string, widths: string[] = DEF): Need => ({ units: { menu: hash }, widths, why: null });
  const scopeAB = new Map([
    ['a', need('aaaa')],
    ['b', need('bbbb', ['412t', '619', '620', '1000', '1280'])],
  ]);
  const body = (block: string) => `## 概要\n\n本文\n\n${block}\n\n---\n\n- 実装: X`;

  it('記録を本文に貼ると、いまの範囲と合う', () => {
    const block = formatBlock(scopeAB, '0123456789abcdef');
    expect(block).toContain('2 ページ（本文とメニュー）');
    // 単位と幅ごとに 1 つ
    expect(parseBlock(body(block))?.layout.map((r) => [r.group, Object.keys(r.pages)])).toEqual([
      ['normal', ['a']],
      ['menu', ['a']],
      ['normal', ['b']],
      ['menu', ['b']],
    ]);
    expect(verify(scopeAB, body(block)).ok).toBe(true);
  });

  it('範囲が空なら記録なしで通る', () => {
    expect(verify(new Map(), '本文だけ')).toMatchObject({ ok: true });
  });

  it('記録が無い・古い・ページが足りない・幅が足りないで、それぞれ落ちる', () => {
    expect(verify(scopeAB, '本文だけ').lines[0]).toMatch(/記録がありません/);
    const old = formatBlock(new Map([...scopeAB, ['a', need('old')]]), 'c');
    expect(verify(scopeAB, old).lines[0]).toMatch(/^古い記録: .*a/);
    const onlyA = formatBlock(new Map([['a', need('aaaa')]]), 'c');
    expect(verify(scopeAB, onlyA).lines[0]).toMatch(/^範囲の漏れ: 記録に無いページ.*b/);
    const narrow = formatBlock(new Map([...scopeAB, ['b', need('bbbb')]]), 'c');
    expect(verify(scopeAB, narrow).lines[0]).toMatch(/^範囲の漏れ: 調べていない幅.*b（619・620）/);
    // メニューの記録だけが古い
    const oldMenu = formatBlock(
      new Map([...scopeAB, ['a', { ...need('aaaa'), units: { normal: 'aaaa', menu: 'x' } }]]),
      'c',
    );
    expect(verify(scopeAB, oldMenu).lines[0]).toMatch(/^古い記録: .*: a（メニュー）$/);
    for (const v of [verify(scopeAB, old), verify(scopeAB, onlyA), verify(scopeAB, narrow), verify(scopeAB, oldMenu)]) {
      expect(v.ok).toBe(false);
      expect(v.lines.at(-1)).toMatch(/bun run local-checks --update-pr/);
    }
  });

  it('メニューだけの範囲は、メニューの記録だけで通り、本文の記録では通らない', () => {
    const menuOnly = new Map([['a', menuNeed('mmmm')]]);
    const block = formatBlock(menuOnly, 'c');
    expect(block).toContain('メニュー 1 ページ');
    expect(parseBlock(block)?.layout).toEqual([{ group: 'menu', w: DEF, pages: { a: 'mmmm' } }]);
    expect(verify(menuOnly, block).ok).toBe(true);
    const wrong = `${BEGIN}\n${JSON.stringify({ v: 2, layout: [{ group: 'normal', w: DEF, pages: { a: 'mmmm' } }] })}\n-->\n要約\n${END}`;
    expect(verify(menuOnly, wrong).lines[0]).toMatch(/^範囲の漏れ: 記録に無いページがあります: a（メニュー）$/);
  });

  it('前の記録で足りる単位を除き、残った単位の組ごとに検査の状態を決める', () => {
    const scope3 = new Map([
      ['a', need('aaaa')],
      ['b', need('bbbb')],
      ['c', menuNeed('cccc')],
    ]);
    // b のメニューだけを前に調べてある
    const prev = parseBlock(formatBlock(new Map([['b', menuNeed('bbbbm')]]), 'p'));
    const left = unmet(scope3, prev ? [prev] : []);
    expect([...left].map(([p, n]) => [p, Object.keys(n.units)])).toEqual([
      ['a', ['normal', 'menu']],
      ['b', ['normal']],
      ['c', ['menu']],
    ]);
    expect(layoutJobs(left)).toEqual([
      { pages: ['a'], widths: DEF, states: null },
      { pages: ['b'], widths: DEF, states: ['既定', 'a', 'b'] },
      { pages: ['c'], widths: DEF, states: ['メニュー'] },
    ]);
    // すべて足りれば空
    expect(unmet(scope3, [parseBlock(formatBlock(scope3, 'q')) as never]).size).toBe(0);
  });

  it('前に本文とメニューを調べていて、メニューだけが変わったら、メニューだけを流す', () => {
    const prev = parseBlock(formatBlock(new Map([['a', need('aaaa')]]), 'p')) as never;
    const now = new Map([['a', { ...need('aaaa'), units: { normal: 'aaaa', menu: 'new' } }]]);
    const left = unmet(now, [prev]);
    expect(left.get('a')?.units).toEqual({ menu: 'new' });
    expect(layoutJobs(left)).toEqual([{ pages: ['a'], widths: DEF, states: ['メニュー'] }]);
  });

  it('幅は単位ごとに数え、別々の記録が別々の単位を満たしてもよい', () => {
    const wide = ['412t', '619', '620', '1000', '1280'];
    const now = new Map([['a', need('aaaa', wide)]]);
    // 本文は広い幅、メニューは既定の幅だけで調べた記録
    const rec = {
      v: 2,
      layout: [
        { group: 'normal' as const, w: wide, pages: { a: 'aaaa' } },
        { group: 'menu' as const, w: DEF, pages: { a: 'aaaam' } },
      ],
    };
    expect(unmet(now, [rec]).get('a')?.units).toEqual({ menu: 'aaaam' });
    expect(verify(now, `${BEGIN}\n${JSON.stringify(rec)}\n-->\n要約\n${END}`).lines[0]).toMatch(
      /^範囲の漏れ: 調べていない幅があります: a（メニュー）（619・620）$/,
    );
    // メニューを広い幅で調べた別の記録と合わせれば足りる
    const menu = { v: 2, layout: [{ group: 'menu' as const, w: wide, pages: { a: 'aaaam' } }] };
    expect(unmet(now, [rec, menu]).size).toBe(0);
  });

  it('組ごとに書き足すと、残りのページだけが流す分に残り、すべて足せば空になる', () => {
    const now = new Map([
      ['a', need('aaaa')],
      ['b', need('bbbb')],
    ]);
    const first = mergeRecords(null, toRuns(new Map([['a', need('aaaa')]])));
    expect([...unmet(now, [first]).keys()]).toEqual(['b']);
    const both = mergeRecords(first, toRuns(new Map([['b', need('bbbb')]])));
    expect(unmet(now, [both]).size).toBe(0);
  });

  it('書き足しても、前の記録のほかのページ・単位・幅を消さない。ハッシュが変わったものは新しい方にする', () => {
    const wide = ['412t', '619', '620'];
    const old = mergeRecords(
      null,
      toRuns(
        new Map([
          ['a', need('aaaa')],
          ['b', need('bbbb')],
          ['z', need('zzzz')],
        ]),
      ),
    );
    const next = mergeRecords(old, [
      // a は同じハッシュで別の幅、b は違うハッシュ。どちらも本文だけ
      { group: 'normal', w: wide, pages: { a: 'aaaa', b: 'new' } },
    ]);
    const all = ['412t', '619', '620', '1000', '1280'];
    const left = unmet(
      new Map([
        ['a', { ...need('aaaa', all), units: { normal: 'aaaa' } }],
        ['b', { ...need('new', wide), units: { normal: 'new', menu: 'bbbbm' } }],
        ['z', need('zzzz')],
      ]),
      [next],
    );
    // b のメニューは前のハッシュのまま残り、幅 619・620 を調べていない分だけが足りない
    expect([...left].map(([p, n]) => [p, n.units])).toEqual([['b', { menu: 'bbbbm' }]]);
    expect(unmet(new Map([['b', { ...need('bbbb'), units: { normal: 'bbbb' } }]]), [next]).size).toBe(1);
  });

  it('範囲の外のページの記録は見ない', () => {
    const block = formatBlock(new Map([...scopeAB, ['z', need('zzzz')]]), 'c');
    expect(verify(scopeAB, block).ok).toBe(true);
  });

  it('読めない記録は落ちる', () => {
    const wrap = (json: string) => `${BEGIN}\n${json}\n-->\n要約\n${END}`;
    expect(verify(scopeAB, wrap('{x')).lines[0]).toBe('記録が読めません: 記録の JSON が読めません');
    expect(verify(scopeAB, wrap('{"v":0,"layout":[]}')).lines[0]).toMatch(/版が違います/);
    // 本文に書いた値は、メッセージに出さない
    expect(verify(scopeAB, wrap('{"v":"1\\n::error::x","layout":[]}')).lines[0]).not.toMatch(/::error::/);
    expect(verify(scopeAB, wrap('{"v":1,"layout":[{"w":["412t"],"pages":{}}]}')).lines[0]).toMatch(/版が違います/);
    expect(verify(scopeAB, wrap('{"v":2,"layout":[{"group":"normal","w":["412t"],"pages":[]}]}')).lines[0]).toMatch(
      /形が違います/,
    );
    // 単位が無い・知らない単位
    expect(verify(scopeAB, wrap('{"v":2,"layout":[{"w":["412t"],"pages":{}}]}')).lines[0]).toMatch(/形が違います/);
    expect(verify(scopeAB, wrap('{"v":2,"layout":[{"group":"x","w":["412t"],"pages":{}}]}')).lines[0]).toMatch(
      /形が違います/,
    );
    const b = formatBlock(scopeAB, 'c');
    expect(verify(scopeAB, `${b}\n${b}`).lines[0]).toMatch(/2 つ/);
    // 終了の目印が欠けたブロックは、JSON が読めても通さない
    expect(verify(scopeAB, b.replace(END, '')).ok).toBe(false);
  });

  it('目印の並びが崩れた本文は差し替えない', () => {
    const b = formatBlock(scopeAB, 'c');
    expect(() => replaceBlock(`${BEGIN}\n古い\n\n本文\n\n${b}`, b)).toThrow(/2 つ/);
    expect(() => replaceBlock(`${END}\n本文\n${BEGIN}\n{}\n-->`, b)).toThrow(/並び/);
  });

  it('コードブロックの中の目印と水平線は見ない', () => {
    const b = formatBlock(scopeAB, 'c');
    const code = `本文\n\n\`\`\`yaml\nx: 1\n---\ny: 2\n\`\`\`\n`;
    expect(replaceBlock(code, b)).toBe(`${code.trimEnd()}\n\n${b}\n`);
    const example = `記録の例:\n\n\`\`\`\n${formatBlock(new Map(), 'e')}\n\`\`\`\n`;
    expect(parseBlock(example)).toBeNull();
    expect(parseBlock(`${example}\n${b}`)?.layout).toHaveLength(4);
    expect(replaceBlock(`${example}\n${b}`, formatBlock(new Map(), 'f'))).toBe(
      `${example}\n${formatBlock(new Map(), 'f')}`,
    );
  });

  it('閉じていないコードブロックのある本文は差し替えない', () => {
    expect(() => replaceBlock('本文\n\n```\nx', formatBlock(new Map(), 'c'))).toThrow(/閉じていない/);
  });

  it('LF と CRLF が混ざった本文でも、最後の水平線の前に足す', () => {
    const b = formatBlock(new Map(), 'c');
    const out = replaceBlock('本文\n説明\r\n\r\n---\n- 実装: X', b);
    expect(out.indexOf(b.split('\n')[0])).toBeLessThan(out.indexOf('---'));
    expect(parseBlock(out)?.v).toBe(2);
  });

  it('CRLF の本文でも水平線の前に足し、改行を CRLF にそろえる', () => {
    const b = formatBlock(new Map(), 'c');
    const out = replaceBlock('本文\r\n\r\n---\r\n\r\n- 実装: X', b);
    expect(out).toBe(`本文\r\n\r\n${b.replaceAll('\n', '\r\n')}\r\n\r\n---\r\n\r\n- 実装: X`);
    expect(parseBlock(out)?.v).toBe(2);
  });

  it('差し替えはブロックだけを替え、無ければ最後の水平線の前（Generated with の行の前）に足す', () => {
    const b1 = formatBlock(scopeAB, '1111111');
    const b2 = formatBlock(new Map(), '2222222');
    expect(replaceBlock(body(b1), b2)).toBe(body(b2));
    expect(replaceBlock('## 概要\n\n本文\n\n🤖 Generated with Claude Code\n\n---\n\n- 実装: X\n', b2)).toBe(
      `## 概要\n\n本文\n\n${b2}\n\n🤖 Generated with Claude Code\n\n---\n\n- 実装: X\n`,
    );
    expect(replaceBlock('本文', b2)).toBe(`本文\n\n${b2}\n`);
    expect(replaceBlock('', b2)).toBe(`${b2}\n`);
  });
});

describe('このリポジトリ', () => {
  const ROOT = new URL('../../', import.meta.url);
  /** 作業ツリーのファイル（コミットしていないものを含み、git が無視するものを除く） */
  const files = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .stdout.split('\0')
    .filter((f) => f && existsSync(new URL(f, ROOT)));
  const real = (): Tree => {
    const read = (p: string): string => readFileSync(new URL(p, ROOT), 'utf8');
    const set = new Set(files);
    return {
      oid: (p) => (set.has(p) ? p : undefined),
      read,
      paths: () => files,
    };
  };

  it('全ページに効くとみなす、import でたどれない src/ のファイルがない', () => {
    expect(groupsOf(real()).unreached).toEqual([]);
  });

  it('public/ の素材が、読むページに入る', () => {
    const g = groupsOf(real());
    const pagesFor = (f: string) => g.pages.filter((p) => g.own.get(p)?.has(f));
    expect(pagesFor('public/demosaic/desk.webp')).toEqual(['demosaic']);
    // 共通のモジュールを通して読むもの
    expect(pagesFor('public/spatial-audio/rain.mp3')).toEqual(expect.arrayContaining(['biquad', 'spatial-audio']));
    // ほかのページの素材を読むもの
    expect(pagesFor('public/white-balance/cafe.jpg')).toEqual(expect.arrayContaining(['color-space', 'white-balance']));
    expect(pagesFor('public/moon/color8.jpg')).toEqual(expect.arrayContaining(['lens', 'moon', 'tide']));
    // 2 段のフォルダ
    expect(pagesFor('public/photos/halo/nikko-2025-07-19.jpg')).toEqual(['halo']);
    expect(g.global.has('public/favicon.svg')).toBe(true);
  });

  it('public/ の素材を、フォルダの名前が文字列に出ない書き方で読むファイルがない', () => {
    // あっても範囲は広がるだけで漏れないが、そのページがすべての素材の変更で範囲に入る
    const t = real();
    const tops = publicTops(files);
    const found = files.filter(
      (f) => f.startsWith('src/') && /\.(ts|astro|css)$/.test(f) && publicRefs(f, t.read(f), tops).any,
    );
    expect(found).toEqual([]);
  });

  it('データ（src/ の JSON・SVG・HTML と public/ の JSON）は public/ の素材を指さない', () => {
    // 範囲の計算はデータの中を読まないので、指していると漏れる。URL は TS・Astro・CSS に書く
    const t = real();
    const tops = publicTops(files);
    const data = files.filter((f) => /^src\/.*\.(json|svg|html)$|^public\/.*\.json$/.test(f));
    expect(data.length).toBeGreaterThan(0);
    expect(data.filter((f) => publicRefs(f, t.read(f), tops).dirs.size)).toEqual([]);
  });

  it('単位の状態は bun run layout の状態と同じ', () => {
    const layout = readFileSync(new URL('scripts/layout.ts', ROOT), 'utf8');
    const states = Object.values(UNITS).flat();
    expect(layout).toContain(`const STATES = [${states.map((x) => `'${x}'`).join(', ')}] as const;`);
  });

  it('既定の幅は bun run layout と同じ', () => {
    const layout = readFileSync(new URL('scripts/layout.ts', ROOT), 'utf8');
    expect(layout).toContain(
      `const DEFAULT_WIDTHS = ${JSON.stringify(DEF).replaceAll('"', "'").replaceAll(',', ', ')};`,
    );
  });
});

describe('ページの数え方', () => {
  const all = Array.from({ length: 20 }, (_, i) => `p${String(i).padStart(2, '0')}`);
  it('全ページ・ほとんど・少し', () => {
    expect(describePages(all, all)).toBe('全 20 ページ');
    expect(describePages(all.slice(1), all)).toBe('19 ページ（p00 を除く）');
    expect(describePages(all.slice(0, 2), all)).toBe('p00・p01');
    expect(describePages(all.slice(0, 15), all.slice(0, 15).concat('x'))).toBe('15 ページ（x を除く）');
  });
});
