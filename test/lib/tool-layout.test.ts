import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOOLS } from '../../src/data/tools';

/* ツールのページの枠（見出し・関連ツール・知らせの置き場）は components/ToolLayout.astro で作る。design/components.md */
const SRC = new URL('../../src/', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, SRC), 'utf8');
const walk = (dir: string, ext: RegExp): string[] =>
  !existsSync(new URL(dir, SRC))
    ? []
    : readdirSync(new URL(dir, SRC), { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? walk(`${dir}${d.name}/`, ext) : ext.test(d.name) ? [`${dir}${d.name}`] : [],
      );
const page = (id: string) => read(`pages/${id}.astro`);
/** ToolLayout の開きタグ（属性の {式} の中の > は飛ばす） */
const layoutTag = (id: string) => /<ToolLayout\b(?:[^>{]|\{[^}]*\})*>/.exec(page(id))?.[0] ?? '';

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
    /* lib/audio/probe.ts の playOrToast も toast() を呼ぶ（再生装置を開けなかったときの知らせ） */
    const uses = (id: string) =>
      walk(`tools/${id}/`, /\.ts$/).some((f) => /from '@lib\/(?:ui\/toast|audio\/probe)'/.test(read(f)));
    const bad = TOOLS.filter((t) => uses(t.id) !== /\stoast(?:=\{true\})?(?=[\s/>])/.test(layoutTag(t.id))).map(
      (t) => t.id,
    );
    expect(bad).toEqual([]);
  });
});
