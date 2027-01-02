/**
 * WebGL を使えないときにメッセージの後ろへ敷く線画が、そろっているかを確かめる。
 * WebGL を使うページを足したら、scripts/gl-art-list.ts に撮り方を書いて線画を作り、メッセージに glArt を付ける
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ARTS } from '../scripts/gl-art-list';
import { glLines, glNote } from '../src/lib/gfx/gl-art';
import SIZE from '../src/lib/gfx/gl-art-size.json';

const ROOT = join(import.meta.dirname, '..'),
  PAGES = join(ROOT, 'src/pages'),
  ART = join(ROOT, 'public/gl-art');

/** WebGL を使うが線画の要らないページと、その理由 */
const INSTEAD = '2D の図に代わる',
  PART = '図の一部だけが WebGL で、残りの図は出る';
const NO_ART: Record<string, string> = {
  timer555: INSTEAD,
  led: INSTEAD,
  pid: INSTEAD,
  reverb: INSTEAD,
  'spatial-audio': INSTEAD,
  trumpet: INSTEAD,
  'pcb-coil': INSTEAD,
  solar: INSTEAD,
  'n-body': INSTEAD,
  calculator: INSTEAD,
  floppy: PART,
  voice: PART,
  oscilloscope: PART,
};

/** WebGL のキャンバスを用意するか。getGL2 の定義（lib/gfx/gl.ts）だけは、読み込むだけのファイルもあるので数えない */
const usesGL = (src: string): boolean =>
  /\bgetGL2\(|getContext\(\s*['"`]webgl/.test(src) && !src.includes('export function getGL2');
const text = (f: string): string => readFileSync(f, 'utf8');
/** ファイルが読み込むファイル。型だけの読み込みは除く */
function imports(file: string): string[] {
  const src = text(file),
    from = [
      ...src.matchAll(
        /^\s*(?:import|export)\s+(?!type\b)[^'"`;]*?from\s*['"]((?:\.|@lib\/|@components\/)[^'"]+)['"]/gm,
      ),
      ...src.matchAll(/\bimport\s*\(?\s*['"]((?:\.|@lib\/|@components\/)[^'"]+)['"]/g),
    ];
  return from.flatMap(([, p]) => {
    const q = p.replace(/\?.*$/, ''),
      at = q.startsWith('@') ? join(ROOT, 'src', q.slice(1)) : join(dirname(file), q);
    return [at, `${at}.ts`, join(at, 'index.ts')].filter((f) => /\.(ts|astro)$/.test(f) && existsSync(f)).slice(0, 1);
  });
}
/** ページから読み込みをたどって届くファイル */
function reach(page: string): string[] {
  const seen = new Set([join(PAGES, `${page}.astro`)]);
  for (const f of seen) for (const g of imports(f)) seen.add(g);
  return [...seen];
}

const pages = readdirSync(PAGES)
  .filter((f) => f.endsWith('.astro'))
  .map((f) => {
    const files = reach(f.slice(0, -6)).map(text);
    return {
      id: f.slice(0, -6),
      gl: files.some((s) => usesGL(s)),
      arts: files.flatMap((s) => [...s.matchAll(/glArt\('([\w-]+)'\)/g)].map((m) => m[1])),
    };
  });
const gl = pages.filter((p) => p.gl);

describe('WebGL を使えないときの線画', () => {
  it('WebGL を使うページには、線画か、線画の要らない理由がある', () => {
    expect(gl.length).toBeGreaterThan(70);
    expect(gl.filter((p) => !p.arts.length && !(p.id in NO_ART)).map((p) => p.id)).toEqual([]);
  });

  it('getGL2 を通さずに WebGL を使うファイルも見つける', () => {
    expect(usesGL("canvas.getContext('webgl2', attrs)")).toBe(true);
    expect(usesGL("canvas.getContext('2d')")).toBe(false);
  });

  it('要らない理由を書いたページは、今も WebGL を使い、線画を付けていない', () => {
    expect(Object.keys(NO_ART).filter((id) => !gl.some((p) => p.id === id && !p.arts.length))).toEqual([]);
  });

  it('ページに付けた名前と、撮り方の一覧がそろう', () => {
    for (const p of pages) for (const n of p.arts) expect([n, ARTS[n]?.page ?? n]).toEqual([n, p.id]);
    expect([...new Set(pages.flatMap((p) => p.arts))].sort()).toEqual(Object.keys(ARTS).sort());
  });

  it('広い画面と狭い画面の絵がそろい、余分な絵がない', () => {
    const want = Object.keys(ARTS).flatMap((n) => [`${n}.webp`, `${n}-m.webp`]);
    expect(readdirSync(ART).sort()).toEqual(want.sort());
  });

  it('縦横比の表が絵と合う', async () => {
    const ratio = async (f: string): Promise<number> => {
      const { width, height } = await sharp(join(ART, `${f}.webp`)).metadata();
      return +(width / height).toFixed(3);
    };
    const want = await Promise.all(Object.keys(ARTS).map(async (n) => [n, [await ratio(n), await ratio(`${n}-m`)]]));
    expect(SIZE).toEqual(Object.fromEntries(want));
  });

  it('1 枚は 50 KB まで', () => {
    expect(readdirSync(ART).filter((f) => statSync(join(ART, f)).size > 50 * 1024)).toEqual([]);
  });
});

describe('glLines', () => {
  it('理由の後と文の間で改行し、「WebGL2 を」の途中では折り返さない', () => {
    expect(glLines('このブラウザでは WebGL2 を使えないため、図を表示できません。音は再生できます。')).toBe(
      'このブラウザでは WebGL2\u00a0を使えないため、\n図を表示できません。\n音は再生できます。',
    );
  });

  it('括弧の補足は次の行へ送り、2 回通しても変わらない', () => {
    const s = glLines('このブラウザでは WebGL2（浮動小数点の描画）を使えないため、空を表示できません。');
    expect(s).toBe('このブラウザでは WebGL2\n（浮動小数点の描画）を使えないため、\n空を表示できません。');
    expect(glLines(s)).toBe(s);
  });
});

describe('glNote', () => {
  const el = (art: string) => {
    const on = new Set<string>();
    const msg = {
      textContent: '一。二。',
      style: { getPropertyValue: () => art },
      classList: { toggle: (c: string, v: boolean) => (v ? on.add(c) : on.delete(c)) },
    } as unknown as HTMLElement;
    return { msg, on };
  };

  it('線画のあるメッセージを図の代わりの形にし、図を残すときは戻す', () => {
    const e = el('url(a.webp)');
    glNote(e.msg);
    expect([...e.on]).toEqual(['gl-note']);
    expect(e.msg.textContent).toBe('一。\n二。');
    glNote(e.msg, false);
    expect([...e.on]).toEqual([]);
  });

  it('線画のないメッセージは変えない', () => {
    const e = el('');
    glNote(e.msg);
    expect([...e.on]).toEqual([]);
    expect(e.msg.textContent).toBe('一。二。');
  });
});
