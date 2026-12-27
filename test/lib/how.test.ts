import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* 「しくみ」パネルは共通の部品（components/HowSteps.astro）と CSS（styles/how.css）で組む。design/page.md の「しくみのパネル」 */
const SRC = new URL('../../src/', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, SRC), 'utf8');
const pages = readdirSync(new URL('pages/', SRC)).filter((f) => f.endsWith('.astro'));
const toolCss = readdirSync(new URL('tools/', SRC), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) =>
    readdirSync(new URL(`tools/${d.name}/`, SRC))
      .filter((f) => f.endsWith('.css'))
      .map((f) => `tools/${d.name}/${f}`),
  );

describe('「しくみ」パネル', () => {
  it('題名はどのページも「しくみ」', () => {
    const bad = pages.filter((f) => {
      const m = read(`pages/${f}`).match(/hid="hd-how"\s+title="([^"]*)"/);
      return m && m[1] !== 'しくみ';
    });
    expect(bad).toEqual([]);
  });

  it('番号の丸はページごとの CSS に書かない', () => {
    const badge = 'border-radius:50%;background:var(--ink);color:var(--surface)';
    /* 「しくみ」パネルではない所の番号。piano-action は図の下の、今の段階の番号 */
    const other = ['tools/piano-action/style.css'];
    expect(toolCss.filter((f) => read(f).includes(badge))).toEqual(other);
  });

  it('工程の再生の配線は how-player.ts だけが持ち、ページの client.ts に手書きしない', () => {
    const own = /#how-(pp|prev|trk)'/;
    const tools = readdirSync(new URL('tools/', SRC), { withFileTypes: true }).filter((d) => d.isDirectory());
    const bad = tools.flatMap((d) =>
      readdirSync(new URL(`tools/${d.name}/`, SRC))
        .filter((f) => f.endsWith('.ts') && own.test(read(`tools/${d.name}/${f}`)))
        .map((f) => `tools/${d.name}/${f}`),
    );
    expect(bad).toEqual([]);
  });

  it('小さな図に囲みの線を付けない（図面の線と二重に見える）', () => {
    const own = /\.[a-z0-9]+-mini(-[a-z]+)?\{[^}]*\bborder:(?!0)/;
    expect(toolCss.filter((f) => own.test(read(f)))).toEqual([]);
  });

  it('工程の枠線のスタイルをページごとの CSS に書かない', () => {
    const own = /\.[a-z0-9]+-how (h3|li)\b|\.[a-z0-9]+-hw>b|\.(mp3|pcm)-st\b|\.how-(g|s|t|no|f|b|d|ar|pv|nx)\b/;
    expect(toolCss.filter((f) => own.test(read(f)))).toEqual([]);
  });
});
