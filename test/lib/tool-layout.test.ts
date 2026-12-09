import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOOLS } from '../../src/data/tools';

/* ツールのページの枠（見出し・関連ツール・知らせの置き場）は components/ToolLayout.astro で作る。design/components.md */
const SRC = new URL('../../src/', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, SRC), 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(new URL(dir, SRC), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(`${dir}${d.name}/`) : /\.ts$/.test(d.name) ? [`${dir}${d.name}`] : [],
  );
const page = (id: string) => read(`pages/${id}.astro`);

describe('ツールのページの枠', () => {
  it('ツールのページは ToolLayout を使い、枠の部品を直に読まない', () => {
    const bad = TOOLS.flatMap((t) =>
      [
        /<ToolLayout id="([^"]+)"/.exec(page(t.id))?.[1] === t.id ? null : 'ToolLayout id',
        ...['SiteLayout', 'PageTitle', 'RelatedTools', 'Toast'].map((c) =>
          new RegExp(`import ${c} from`).test(page(t.id)) ? c : null,
        ),
      ]
        .filter((m) => m !== null)
        .map((m) => `${t.id}: ${m}`),
    );
    expect(bad).toEqual([]);
  });

  it('入口のスクリプトは slot="script" の Fragment に書く', () => {
    const bad = TOOLS.filter((t) => !/<Fragment slot="script">\s*<script>/.test(page(t.id))).map((t) => t.id);
    expect(bad).toEqual([]);
  });

  it('toast() を使うページだけが知らせの置き場を出す', () => {
    const uses = (id: string) => walk(`tools/${id}/`).some((f) => /from '@lib\/ui\/toast'/.test(read(f)));
    const bad = TOOLS.filter((t) => uses(t.id) !== /<ToolLayout\b[^>]*\stoast[\s>]/.test(page(t.id))).map((t) => t.id);
    expect(bad).toEqual([]);
  });
});
