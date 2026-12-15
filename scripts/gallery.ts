/**
 * 部品の見本ページ（src/gallery/）を /tools/parts/ に足す（astro.config.ts の integrations に入れる）。
 * 足すのは開発サーバと、環境変数 TOOLS_GALLERY=1 を付けたビルド（scripts/shot-diff.ts が使う）のときだけ。
 * 公開するビルドには出さない。src/gallery/index.astro は /tools/parts/、ほかの <名前>.astro は /tools/parts/<名前>/ になる。
 * ページは小文字で始まる .astro。大文字で始まる .astro（Nav.astro など）は見本のページが使う部品
 */
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

const DIR = new URL('../src/gallery/', import.meta.url);

/** 見本のページの名前（index と、ほかの小文字で始まる .astro）。並びは名前の順 */
export function galleryPages(): string[] {
  return readdirSync(DIR)
    .filter((f) => /^[a-z][a-z0-9-]*\.astro$/.test(f))
    .map((f) => f.slice(0, -'.astro'.length))
    .sort();
}

export function gallery(): AstroIntegration {
  return {
    name: 'gallery',
    hooks: {
      'astro:config:setup': ({ command, injectRoute }) => {
        if (command !== 'dev' && process.env.TOOLS_GALLERY !== '1') return;
        for (const p of galleryPages())
          injectRoute({
            pattern: p === 'index' ? '/parts' : `/parts/${p}`,
            entrypoint: fileURLToPath(new URL(`${p}.astro`, DIR)),
          });
      },
    },
  };
}
