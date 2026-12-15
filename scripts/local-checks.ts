/**
 * 重いブラウザの検査をローカルで流し、PR 本文に貼る記録を出す。CI は記録と範囲を照らすだけで、ブラウザを起動しない。
 * 使い方は DEVELOPMENT.md の「ローカルの検査の記録」
 *
 *   bun run local-checks                 範囲を計算して崩れの検査を流し、記録を出す
 *     --update-pr                        今のブランチの PR の本文の記録を差し替える（gh pr edit）
 *     --dry-run                          範囲と、流す検査だけを出す
 *     --par 4                            bun run layout の --par
 *   bun run local-checks verify --base <rev> --body-file <file>
 *                                        照らすだけ（CI が使う）。範囲は <rev> から分かれた点と HEAD で決める
 *
 * - 範囲とハッシュは scripts/local-checks-scope.ts、記録の形は scripts/local-checks-record.ts
 * - 流すのはコミットした版。作業ツリーに変更があれば止まる
 * - 前に記録したページ（この worktree で前に流したもの。--update-pr では PR 本文の記録も）のうち、
 *   ハッシュと幅が今も合うものは流し直さない
 * - 重い検査は、同じリポジトリのほかの worktree と同時に走らせない（ロックと、ほかの検査のプロセスを待つ）
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failUsage, takeFlag, takeOpt } from './lib/cli';
import { git as gitIn, gitTree as gitTreeIn } from './lib/git-tree';
import { sleepSync } from './lib/sleep';
import {
  formatBlock,
  type LocalRecord,
  parseBlock,
  recordedPages,
  replaceBlock,
  satisfies,
  toRuns,
  verify,
} from './local-checks-record';
import { type Need, pagesOf, scopeOf, type Tree } from './local-checks-scope';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/** 同時に走らせない検査のプロセス（コマンドラインで見分ける） */
const HEAVY = /scripts[\\/](layout|style|behavior|audio-golden|layout-shift|loudness)\.ts\b/;
/** ほかの検査を待つ間隔 [ms] */
const WAIT_MS = 30_000;

function usage(msg?: string): never {
  failUsage(
    '使い方:\n  bun run local-checks [--update-pr] [--dry-run] [--par N]\n' +
      '  bun run local-checks verify --base <rev> --body-file <file>',
    msg,
  );
}

/* ---------- git ---------- */
const git = (args: string[]): string => gitIn(ROOT, args);
const gitTree = (rev: string): Tree => gitTreeIn(ROOT, rev);
const mergeBase = (rev: string): string => git(['merge-base', rev, 'HEAD']).trim();

/** 範囲を計算する */
function scopeFrom(base: string): Map<string, Need> {
  return scopeOf(gitTree(base), gitTree('HEAD'));
}

/* ---------- 照合（CI） ---------- */
const args = process.argv.slice(2);
if (args[0] === 'verify') {
  args.shift();
  const base = takeOpt(args, '--base', usage);
  const bodyFile = takeOpt(args, '--body-file', usage);
  if (!base || !bodyFile) usage('--base と --body-file を渡してください');
  if (args.length) usage(`${args[0]} は使えません`);
  const scope = scopeFrom(mergeBase(base));
  const v = verify(scope, readFileSync(bodyFile, 'utf8'));
  for (const l of v.lines) (v.ok ? console.log : console.error)(l);
  if (scope.size) console.log(`範囲: ${[...scope].map(([p, n]) => `${p}(${n.widths.join(',')})`).join(' ')}`);
  process.exit(v.ok ? 0 : 1);
}

/* ---------- ローカルで流す ---------- */
const updatePr = takeFlag(args, '--update-pr');
const dryRun = takeFlag(args, '--dry-run');
const parArg = takeOpt(args, '--par', usage);
if (parArg !== undefined && !/^[1-9]\d*$/.test(parArg)) usage('--par には 1 以上の整数を渡してください');
if (args.length) usage(`${args[0]} は使えません`);

/** 作業ツリーに変更がない（追跡していないファイルも含む）ことを確かめる */
function needClean(): void {
  const s = git(['status', '--porcelain', '--untracked-files=normal']).trim();
  if (s) {
    console.error(`作業ツリーに、コミットしていない変更があります。コミットしてから流してください:\n${s}`);
    process.exit(2);
  }
}

needClean();
const head = git(['rev-parse', 'HEAD']).trim();
if (spawnSync('git', ['fetch', '--quiet', 'origin', 'main'], { cwd: ROOT, stdio: 'inherit' }).status !== 0)
  console.error('origin の main を取りに行けませんでした。手元の origin/main で範囲を決めます');
const scope = scopeFrom(mergeBase('origin/main'));
const allPages = pagesOf(gitTree('HEAD'));

/** この worktree で前に出した記録 */
const statePath = resolve(ROOT, git(['rev-parse', '--git-path', 'local-checks.json']).trim());
const previous: LocalRecord[] = [];
if (existsSync(statePath))
  try {
    previous.push(JSON.parse(readFileSync(statePath, 'utf8')));
  } catch {
    console.error(`前の記録（${statePath}）が読めないので使いません`);
  }

/** 今のブランチの PR。無ければ null */
function currentPr(): { number: number; body: string } | null {
  const r = spawnSync('gh', ['pr', 'view', '--json', 'number,body'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) return null;
  return JSON.parse(r.stdout);
}
const pr = updatePr ? currentPr() : null;
if (updatePr && !pr) {
  console.error('このブランチの PR が見つかりません。--update-pr を付けずに流し、出た記録を PR 本文に貼ってください');
  process.exit(2);
}
if (pr)
  try {
    const rec = parseBlock(pr.body);
    if (rec) previous.push(rec);
  } catch (e) {
    console.error(`PR 本文の記録を使いません: ${(e as Error).message}`);
  }

/** 前の記録で足りるページと、流すページ */
const done = new Map<string, Need>();
const pending = new Map<string, Need>();
for (const [p, need] of scope) {
  const ok = previous.some((rec) => satisfies(recordedPages(rec).get(p), need));
  (ok ? done : pending).set(p, need);
}

const describe = (m: Map<string, Need>): string =>
  m.size === allPages.length && allPages.every((p) => m.has(p)) ? `全 ${m.size} ページ` : [...m.keys()].join(' ');
console.log(`範囲: ${scope.size ? describe(scope) : 'なし（描画に関わるファイルの変更がない）'}`);
if (done.size) console.log(`前の記録で足りるページ: ${describe(done)}`);
const runs = toRuns(pending);
for (const r of runs) {
  const pages = Object.keys(r.pages);
  const cmd = `bun run layout ${pages.length === allPages.length ? '' : `${pages.join(' ')} `}--width ${r.w.join(',')}`;
  console.log(`流す検査: ${cmd}`);
}
if (dryRun) process.exit(0);

/* ---------- 同時に走らせない ---------- */
/** リポジトリのすべての worktree で共有するロック。取れるまで待つ。終わると外れる */
function lock(): void {
  const dir = resolve(ROOT, git(['rev-parse', '--git-common-dir']).trim(), 'local-checks.lock');
  let told = false;
  for (;;) {
    try {
      mkdirSync(dir);
      writeFileSync(join(dir, 'pid'), String(process.pid));
      const release = () => rmSync(dir, { recursive: true, force: true });
      process.on('exit', release);
      for (const sig of ['SIGINT', 'SIGTERM'] as const)
        process.on(sig, () => {
          release();
          process.exit(130);
        });
      return;
    } catch {
      const pid = Number(readFileSafe(join(dir, 'pid')));
      if (pid && !alive(pid)) {
        rmSync(dir, { recursive: true, force: true });
        continue;
      }
      if (!told) console.log(`ほかの worktree の local-checks（PID ${pid || '不明'}）が終わるのを待ちます`);
      told = true;
      sleepSync(WAIT_MS);
    }
  }
}
function readFileSafe(f: string): string {
  try {
    return readFileSync(f, 'utf8');
  } catch {
    return '';
  }
}
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}
/** local-checks を通さずに流している重い検査（bun run layout・style・behavior など）が終わるまで待つ */
function waitHeavy(): void {
  if (process.platform === 'win32') return;
  let told = false;
  for (;;) {
    const r = spawnSync('ps', ['-A', '-o', 'pid=', '-o', 'command='], { encoding: 'utf8' });
    const others = (r.stdout ?? '').split('\n').filter((l) => HEAVY.test(l) && Number.parseInt(l, 10) !== process.pid);
    if (!others.length) return;
    if (!told) console.log(`ほかの重い検査が終わるのを待ちます:\n  ${others.map((l) => l.trim()).join('\n  ')}`);
    told = true;
    sleepSync(WAIT_MS);
  }
}

function run(cmd: string, cmdArgs: string[]): void {
  console.log(`$ ${cmd} ${cmdArgs.join(' ')}`);
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`${cmd} ${cmdArgs.join(' ')} が失敗しました（終了コード ${r.status}）。記録は出しません`);
    process.exit(1);
  }
}

if (pending.size) {
  lock();
  waitHeavy();
  run('bun', ['run', 'build']);
  for (const r of runs) {
    const pages = Object.keys(r.pages);
    const par = parArg ? ['--par', parArg] : [];
    run('bun', [
      'scripts/layout.ts',
      ...(pages.length === allPages.length ? [] : pages),
      '--width',
      r.w.join(','),
      ...par,
    ]);
  }
  // 流している間に版が変わっていないこと
  needClean();
  if (git(['rev-parse', 'HEAD']).trim() !== head) {
    console.error('流している間に HEAD が変わりました。記録は出しません。もう一度流してください');
    process.exit(1);
  }
}

/* ---------- 記録 ---------- */
const block = formatBlock(scope, head);
const saved = parseBlock(block);
if (saved) writeFileSync(statePath, JSON.stringify(saved));
if (pr) {
  const file = join(tmpdir(), `local-checks-${process.pid}.md`);
  writeFileSync(file, replaceBlock(pr.body, block));
  try {
    run('gh', ['pr', 'edit', String(pr.number), '--body-file', file]);
  } finally {
    rmSync(file, { force: true });
  }
  console.log(`PR #${pr.number} の本文の記録を差し替えました`);
} else {
  console.log('\nPR 本文に次のブロックを貼ってください（--update-pr で差し替えもできます）:\n');
  console.log(block);
}
