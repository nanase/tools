/** 語の検査で調べるファイルと、ページごとの組。scripts/wording.ts とテストが使う */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { git } from '../lib/git-tree';
import { TARGET } from './extract';

export const PENDING = 'scripts/wording/pending.txt';

/** 廃案の資料は当時の記録なので調べない */
const SKIP = /^design\/shelved\//;

/** 調べるファイル。まだコミットしていないファイルも含み、作業ツリーで消したファイルは除く */
export const targetFiles = (root: string): string[] =>
  git(root, ['ls-files', '-co', '--exclude-standard', '-z'])
    .split('\0')
    .filter((f) => TARGET.test(f) && !SKIP.test(f) && existsSync(join(root, f)))
    .sort();

export const pageIds = (files: string[]): string[] =>
  files.flatMap((f) => /^src\/pages\/([^/]+)\.astro$/.exec(f)?.[1] ?? []);

/** ファイルを持つページの id。2 ページ以上で使うファイルなら undefined */
export function pageOf(path: string, ids: string[]): string | undefined {
  const m =
    /^src\/pages\/([^/]+)\.astro$/.exec(path) ??
    /^src\/(?:tools|pages)\/([^/]+)\//.exec(path) ??
    /^design\/pages\/([^/]+)\.md$/.exec(path);
  if (m) return ids.includes(m[1]) ? m[1] : undefined;
  /* テストとスクリプトは「<id>.test.ts」「<id>-<部分>.ts」。piano-action は piano に入れない */
  const name = /^(?:test|scripts)\/([^/]+?)(?:\.test)?\.ts$/.exec(path)?.[1];
  if (!name) return undefined;
  return ids.filter((id) => name === id || name.startsWith(`${id}-`)).sort((a, b) => b.length - a.length)[0];
}

/** 未対応の一覧にあるファイル。一覧がなければ空 */
export function readPending(root: string): string[] {
  const p = join(root, PENDING);
  if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'));
}
