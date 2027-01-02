import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import postcss from 'postcss';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASE, ORIGIN } from '../../src/data/redirects';
import { selectorClasses } from '../helpers/css';

/* 部品の見本（src/gallery/）に、共通の部品の漏れがないか。部品を足したら見本にも並べ、並べないなら下の表に理由を書く。
   DEVELOPMENT.md の「部品の見本」 */

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const GALLERY = join(ROOT, 'src/gallery');
const COMPONENTS = join(ROOT, 'src/components');

/** 見本に並べない部品と理由 */
const SKIP_COMPONENTS: Record<string, string> = {
  ToolLayout:
    'ツールのページの枠で、data/tools.ts のツールの id が要る。見本は SiteLayout で組み、中の PageTitle・RelatedTools・Toast を並べる',
  DsShapeRow: 'データ構造のページの styles/ds.css で形が付く。全ページの比較で撮る',
  FloatPanel: '画面の右下に固定で出て、見本のほかの部品に重なる。全ページの比較で撮る',
  FloatButton: '開閉する FloatPanel と組で使う。全ページの比較で撮る',
  DriveFloat: 'FloatPanel に運転の操作を入れたもの。全ページの比較で撮る',
  FigureNotes: '図の canvas に重ね、名前の位置をページの script が毎回渡す。全ページの比較で撮る',
};

const SCRIPT = '見本の script が制御を動かして付ける';
const ACTION = '操作したときや、ページの計算の途中にだけ付く。見本は開いた直後の形を並べる';
const HOME = 'トップのページ（index）の一覧と絞り込みだけで使う。全ページの比較で撮る';
const ART =
  'ツールのカードの図柄の線と塗り。図柄ごとに使う色が違い、見本の関連ツールの 4 枚には出ない。トップの全カードで撮る';
/** site.css のクラスのうち、見本の HTML に出ないものと理由 */
const SKIP_CLASSES: Record<string, string> = {
  ...Object.fromEntries(
    ['gl-note', 'gl-low', 'gl-high'].map((c) => [c, 'WebGL を使えないときだけ図の代わりに出る。見本に図はない']),
  ),
  'fs-on': '図を全画面にしている間だけ付く',
  ...Object.fromEntries(['on', 'mod', 'off', 'pv', 'gone'].map((c) => [c, SCRIPT])),
  ...Object.fromEntries(
    [
      'drag',
      'ed',
      'dirty',
      'bad',
      'fl',
      'nb',
      'fx',
      'anim',
      'theming',
      'half',
      'sc-tint',
      'sc-band',
      'mf-row',
      'div',
      'mf-hd',
      'mf-ch',
      'mf-nm',
      'mf-rng',
      'mf-band',
      'mf-line',
      'out',
      'stale',
    ].map((c) => [c, ACTION]),
  ),
  'mi-leds': 'FM 音源のページだけが書くチャンネルの LED（MidiPanel の外）。全ページの比較で撮る',
  ...Object.fromEntries(
    ['page', 'swap', 'qf', 'dim', 'filtering', 'filter', 'count', 'count-all', 'views', 'empty'].map((c) => [c, HOME]),
  ),
  ...Object.fromEntries(
    [
      'fr',
      'g',
      's0',
      's1',
      's2',
      's3',
      's4',
      's5',
      'fs',
      'w0',
      'w1',
      'w2',
      'w3',
      'w4',
      'pl',
      'pd',
      'ih',
      'sn',
      'sk',
    ].map((c) => [c, ART]),
  ),
};

/** 見本のページ（小文字で始まる .astro。scripts/gallery.ts の galleryPages と同じ決まり） */
const PAGES = readdirSync(GALLERY).filter((f) => /^[a-z][a-z0-9-]*\.astro$/.test(f));

/** .astro が import して本文でタグとして使う .astro（別名 @components/ と相対パス）。import だけでは数えない */
function astroImports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const front = m?.[1] ?? '',
    body = text.slice(m?.[0].length ?? 0);
  return [...front.matchAll(/^import\s+(\w+)\s+from\s+'([^']+\.astro)';/gm)]
    .filter(([, name]) => new RegExp(`<${name}[\\s/>]`).test(body))
    .map(([, , s]) =>
      s.startsWith('@components/') ? join(COMPONENTS, s.slice('@components/'.length)) : resolve(dirname(file), s),
    );
}

/** 見本のページから import でたどれる src/components/ の部品の名前 */
function shownComponents(): Set<string> {
  const seen = new Set<string>();
  const todo = PAGES.map((p) => join(GALLERY, p));
  for (let f = todo.pop(); f; f = todo.pop()) {
    if (seen.has(f)) continue;
    seen.add(f);
    todo.push(...astroImports(f));
  }
  return new Set(
    [...seen].filter((f) => dirname(f) === COMPONENTS).map((f) => f.slice(COMPONENTS.length + 1, -'.astro'.length)),
  );
}

const allComponents = readdirSync(COMPONENTS)
  .filter((f) => f.endsWith('.astro'))
  .map((f) => f.slice(0, -'.astro'.length));

describe('見本の部品', () => {
  const shown = shownComponents();

  it('見本のページがある', () => {
    expect(PAGES).toContain('index.astro');
  });

  it('src/components/ の部品は、見本に並べるか、並べない理由を書く', () => {
    const missing = allComponents.filter((c) => !shown.has(c) && !(c in SKIP_COMPONENTS));
    expect(missing).toEqual([]);
  });

  it('並べない理由を書いた部品は、今もあり、見本に並べていない', () => {
    const stale = Object.keys(SKIP_COMPONENTS).filter((c) => !allComponents.includes(c) || shown.has(c));
    expect(stale).toEqual([]);
  });
});

describe('見本の site.css のクラス', () => {
  /** site.css のセレクタに出るクラス名 */
  const defined = new Set<string>();
  postcss.parse(readFileSync(join(ROOT, 'src/styles/site.css'), 'utf8')).walkRules((r) => {
    for (const c of selectorClasses(r.selector)) defined.add(c);
  });
  /** 見本のページを描いた HTML の class に出る名前 */
  const used = new Set<string>();
  beforeAll(async () => {
    const container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
    const pages = import.meta.glob<{ default: AstroComponentFactory }>('../../src/gallery/[a-z]*.astro');
    for (const load of Object.values(pages)) {
      const html = await container.renderToString((await load()).default);
      for (const [, v] of html.matchAll(/\sclass="([^"]*)"/g)) for (const c of v.split(/\s+/)) if (c) used.add(c);
    }
  });

  it('site.css のクラスは、見本の HTML に出るか、出ない理由を書く', () => {
    expect(defined.size).toBeGreaterThan(200);
    const missing = [...defined].filter((c) => !used.has(c) && !(c in SKIP_CLASSES)).sort();
    expect(missing).toEqual([]);
  });

  it('出ない理由を書いたクラスは、今も site.css にあり、見本の HTML に出ていない', () => {
    const stale = Object.keys(SKIP_CLASSES).filter((c) => !defined.has(c) || used.has(c));
    expect(stale).toEqual([]);
  });
});
