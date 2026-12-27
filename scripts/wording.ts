/**
 * 日本語の文言を design/wording.md の表と照らし、避ける語と多すぎる読点を探す。決まりと手順は DEVELOPMENT.md の
 * 「文言の書き方と検査」
 *
 *   bun run wording                      # 全体のエラー。未対応の一覧にあるファイルは除く
 *   bun run wording piano                # ページ 1 つのエラーと注意（本文・部品・設計文書・テスト）
 *   bun run wording design/page.md src/lib/ui/   # ファイルやフォルダのエラーと注意
 *   bun run wording --changed            # main から変えた行だけのエラーと注意
 *   bun run wording --list piano         # 画面に出る文言を、画面の順に近い形で書き出す
 *   bun run wording --done               # エラーのなくなったファイルを未対応の一覧から外す
 *
 *   --kind ui|doc|com   画面の文字列・文書・コメントの 1 つに絞る
 *   --errors            エラーだけを出す
 *
 * エラーがあれば終了コード 1、使い方の誤りは 2
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failUsage, takeFlag, takeOpt } from './lib/cli';
import { git } from './lib/git-tree';
import { checkFile } from './wording/check';
import { extract, type Kind } from './wording/extract';
import { PENDING, pageIds, pageOf, readPending, targetFiles } from './wording/files';
import { type Finding, readRules, WORDING } from './wording/rules';

const HELP =
  '使い方: bun run wording [--changed | --done | --list <ページ>] [--kind ui|doc|com] [--errors] [ページかファイルかフォルダ…]';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = 'src/data/tools.ts';
const KINDS: Record<Kind, string> = { ui: '画面', doc: '文書', com: 'コメント' };
const usage = (msg: string): never => failUsage(HELP, msg);

const args = process.argv.slice(2);
const list = takeOpt(args, '--list', usage),
  kind = takeOpt(args, '--kind', usage),
  changed = takeFlag(args, '--changed'),
  done = takeFlag(args, '--done'),
  errorsOnly = takeFlag(args, '--errors');
const unknown = args.find((a) => a.startsWith('-'));
if (unknown) usage(`${unknown} は使えません`);
if (kind !== undefined && !(kind in KINDS)) usage('--kind の値は ui・doc・com のどれかです');
if ([changed, done, list !== undefined, args.length > 0].filter(Boolean).length > 1)
  usage('--changed・--done・--list・調べる対象は、どれか 1 つだけを指定してください');

const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const files = targetFiles(root),
  ids = pageIds(files);

/** ツールの一覧のうち、ページの項目の範囲 */
function toolRange(id: string): { from: number; to: number } | undefined {
  const src = read(TOOLS),
    from = src.indexOf(`id: '${id}',`);
  return from < 0 ? undefined : { from, to: src.indexOf('\n  },', from) };
}

const lineOf = (src: string, at: number): number => src.slice(0, at).split('\n').length;

/** main から分かれた後に変えた行。まだ git に入れていないファイルは全部の行 */
function changedLines(): Map<string, (line: number) => boolean> {
  const main = ['origin/main', 'main'].find((r) => {
    try {
      return git(root, ['rev-parse', '--verify', '--quiet', `${r}^{commit}`]) !== '';
    } catch {
      return false;
    }
  });
  if (!main) throw new Error('origin/main も main も見つかりません。git fetch origin main を実行してください');
  const base = git(root, ['merge-base', main, 'HEAD']).trim();
  const out = new Map<string, (line: number) => boolean>();
  let ranges: [number, number][] = [];
  const diff = ['-c', 'core.quotePath=false', 'diff', '-U0', '--no-color', '--no-ext-diff', '--no-prefix', base];
  for (const l of git(root, diff).split('\n')) {
    const file = /^\+\+\+ (.+?)\t?$/.exec(l),
      hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (file) {
      const own: [number, number][] = [];
      ranges = own;
      out.set(file[1], (n) => own.some(([a, b]) => a <= n && n < b));
    } else if (hunk) ranges.push([Number(hunk[1]), Number(hunk[1]) + Number(hunk[2] ?? 1)]);
  }
  for (const f of git(root, ['ls-files', '-o', '--exclude-standard', '-z']).split('\0')) if (f) out.set(f, () => true);
  return out;
}

/** 調べるファイルと、その中で結果を出す行 */
function targets(): Map<string, (line: number) => boolean> {
  const all = () => true;
  if (changed) {
    const lines = changedLines();
    return new Map(files.flatMap((f) => (lines.has(f) ? [[f, lines.get(f) ?? all]] : [])));
  }
  if (!args.length) {
    const pending = new Set(readPending(root));
    return new Map(files.filter((f) => !pending.has(f)).map((f) => [f, all]));
  }
  const out = new Map<string, (line: number) => boolean>();
  for (const a of args) {
    if (ids.includes(a)) {
      for (const f of files) if (pageOf(f, ids) === a) out.set(f, all);
      const r = toolRange(a);
      if (r) {
        const src = read(TOOLS),
          [from, to] = [lineOf(src, r.from), lineOf(src, r.to)];
        const before = out.get(TOOLS) ?? (() => false);
        out.set(TOOLS, (n) => before(n) || (from <= n && n <= to));
      }
      continue;
    }
    const path = a.replace(/\/$/, ''),
      hit = files.filter((f) => f === path || f.startsWith(`${path}/`));
    if (!hit.length) usage(`${a} という名前のページ・ファイル・フォルダは、調べる対象にありません`);
    for (const f of hit) out.set(f, all);
  }
  return out;
}

/** 見つけた文の行のどれかが、結果を出す行か */
function touches(x: Finding, inRange: (line: number) => boolean): boolean {
  for (let n = x.line; n <= x.to; n++) if (inRange(n)) return true;
  return false;
}

function report(found: Finding[]): void {
  for (const level of ['error', 'note'] as const)
    for (const k of ['ui', 'doc', 'com'] as const) {
      const xs = found.filter((x) => x.level === level && x.kind === k);
      if (!xs.length) continue;
      console.log(`\n${level === 'error' ? 'エラー' : '注意'}（${KINDS[k]}）: ${xs.length} 件`);
      for (const x of xs)
        console.log(`  ${x.path}:${x.line} ${x.word === '読点' ? `「${x.found}」` : x.found} → ${x.use}`);
    }
}

/** ページの文言を、本文の順に書き出す。部品（Theory.astro など）は使う所に挟み、TS の文字列は最後に並べる */
function printTexts(id: string): void {
  const seen = new Set<string>();
  const print = (path: string, from: number, to: number, texts: { start: number; text: string }[], src: string) => {
    const xs = texts.filter((t) => from <= t.start && t.start < to);
    if (xs.length) console.log(`\n## ${path}`);
    for (const t of xs) console.log(`${lineOf(src, t.start)}: ${t.text}`);
  };
  const walk = (path: string): void => {
    if (seen.has(path)) return;
    seen.add(path);
    const src = read(path),
      { texts, uses = [] } = extract(path, src);
    const parts = new Map(
      [...src.matchAll(/^import (\w+) from '(\.[^']+\.astro)'/gm)].map((m) => [
        m[1],
        posix.join(posix.dirname(path), m[2]),
      ]),
    );
    let at = 0;
    for (const u of uses) {
      const part = parts.get(u.name);
      if (!part || seen.has(part) || pageOf(part, ids) !== id || !existsSync(join(root, part))) continue;
      print(path, at, u.start, texts, src);
      walk(part);
      at = u.start;
    }
    print(path, at, Number.POSITIVE_INFINITY, texts, src);
  };
  const r = toolRange(id),
    tools = read(TOOLS);
  if (r) print(TOOLS, r.from, r.to, extract(TOOLS, tools).texts, tools);
  walk(`src/pages/${id}.astro`);
  /* カードの図柄の文字列は、画面の文言ではない */
  const own = files.filter((f) => f.startsWith(`src/tools/${id}/`) && !/\/card-[^/]*\.ts$/.test(f));
  for (const f of [...own.filter((f) => f.endsWith('.astro')), ...own.filter((f) => /\.m?ts$/.test(f))]) walk(f);
}

const rules = readRules(read(WORDING));
if (list !== undefined) {
  if (!ids.includes(list)) usage(`${list} という id のページはありません`);
  printTexts(list);
} else if (done) {
  const rest = new Set(
    readPending(root).filter((f) => files.includes(f) && checkFile(f, read(f), rules, { errorsOnly: true }).length),
  );
  const before = existsSync(join(root, PENDING)) ? read(PENDING).split('\n') : [];
  const after = before.filter((l) => !l || l.startsWith('#') || rest.has(l));
  if (after.length < before.length) writeFileSync(join(root, PENDING), after.join('\n'));
  console.log(`一覧から ${before.length - after.length} 件を外しました。残りは ${rest.size} 件です`);
} else {
  const whole = !changed && !args.length,
    found: Finding[] = [];
  for (const [path, inRange] of targets())
    for (const x of checkFile(path, read(path), rules, { errorsOnly: errorsOnly || whole }))
      if (touches(x, inRange) && (kind === undefined || x.kind === kind)) found.push(x);
  report(found);
  const errors = found.filter((x) => x.level === 'error').length;
  console.log(`\nエラー ${errors} 件${errorsOnly || whole ? '' : `・注意 ${found.length - errors} 件`}`);
  if (whole) console.log(`未対応の一覧の ${readPending(root).length} ファイルは調べていません（${PENDING}）`);
  if (errors) process.exitCode = 1;
}
