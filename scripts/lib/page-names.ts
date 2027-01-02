/**
 * src/pages/ のページの名前。名前は src/pages/ からの相対パスから .astro を除いたもので、下の階層のページは
 * piano/versions のように / を含む。ページを集める道具（scripts/page-driver.ts・scripts/local-checks-scope.ts・
 * scripts/layout-shift.ts・scripts/audio-pages.ts）が同じ集め方を使う
 */
import { readdirSync } from 'node:fs';
import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXT = '.astro';
const PAGES = fileURLToPath(new URL('../../src/pages/', import.meta.url));

/** src/pages/ からの相対パス（/ 区切り）の並びから、ページの名前を集める */
export const pageNames = (files: readonly string[]): string[] =>
  files
    .filter((f) => f.endsWith(EXT))
    .map((f) => f.slice(0, -EXT.length))
    .sort();

/** 作業ツリーの全ページの名前（index を含む） */
export const pagesIn = (dir = PAGES): string[] =>
  pageNames(readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((f) => f.split(sep).join('/')));

/** ページの名前をファイル名に使う形にする（piano/versions → piano_versions）。ページの名前には _ を使わない */
export const pageSlug = (page: string): string => page.replaceAll('/', '_');
