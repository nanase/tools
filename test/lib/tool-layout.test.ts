import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TOOLS } from '../../src/data/tools';

/* ツールのページのレイアウト（見出し・関連ツール・通知の表示場所）は components/ToolLayout.astro で作る。design/components.md */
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

describe('ツールのページのレイアウト', () => {
  it('ツールのページは ToolLayout を使い、レイアウトの部品を直接読まない', () => {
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

  it('toast() を使うページだけが通知の表示場所を出す', () => {
    /* lib/audio/probe.ts の playOrToast（再生装置を開けなかった）と calc-loop.ts の CalcLoop（計算が落ちた）も toast() を呼ぶ */
    const uses = (id: string) =>
      walk(`tools/${id}/`, /\.ts$/).some((f) =>
        /from '@lib\/(?:ui\/toast|audio\/probe|audio\/calc-loop)'/.test(read(f)),
      );
    const bad = TOOLS.filter((t) => uses(t.id) !== /\stoast(?:=\{true\})?(?=[\s/>])/.test(layoutTag(t.id))).map(
      (t) => t.id,
    );
    expect(bad).toEqual([]);
  });
});
