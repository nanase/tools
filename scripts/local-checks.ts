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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failUsage, takeFlag, takeOpt } from './lib/cli';
import { git as gitIn, gitTree as gitTreeIn } from './lib/git-tree';
import { sleepSync } from './lib/sleep';
import {
  checkRecord,
  formatBlock,
  type LocalRecord,
  locateBlock,
  parseBlock,
  recordedPages,
  replaceBlock,
  satisfies,
  toRuns,
  verify,
} from './local-checks-record';
import { groupsOf, type Need, pagesOf, scopeOf, type Tree } from './local-checks-scope';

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
const headTree = gitTree('HEAD');
const scope = scopeOf(gitTree(mergeBase('origin/main')), headTree);
const allPages = pagesOf(headTree);
const unreached = groupsOf(headTree).unreached;
if (unreached.length)
  console.error(
    `どのページからも import でたどれない src/ のファイルがあるので、全ページに効くとみなします（bun run test も落ちます）:\n  ${unreached.join('\n  ')}`,
  );

/** この worktree で前に出した記録 */
const statePath = resolve(ROOT, git(['rev-parse', '--git-path', 'local-checks.json']).trim());
const previous: LocalRecord[] = [];
if (existsSync(statePath))
  try {
    previous.push(checkRecord(JSON.parse(readFileSync(statePath, 'utf8'))));
  } catch {
    console.error(`前の記録（${statePath}）が読めないので使いません`);
  }

/** PR の本文。number を省くと今のブランチの PR。無ければ null */
function prBody(number?: number): { number: number; body: string } | null {
  const r = spawnSync('gh', ['pr', 'view', ...(number ? [String(number)] : []), '--json', 'number,body'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (r.status !== 0) return null;
  return JSON.parse(r.stdout);
}
const pr = updatePr ? prBody() : null;
if (updatePr && !pr) {
  console.error('このブランチの PR が見つかりません。--update-pr を付けずに流し、出た記録を PR 本文に貼ってください');
  process.exit(2);
}
if (pr) {
  // 差し替えられない本文なら、重い検査を流す前に止める
  try {
    locateBlock(pr.body);
  } catch (e) {
    console.error(`PR 本文の記録のブロックを直してから流してください: ${(e as Error).message}`);
    process.exit(2);
  }
  try {
    const rec = parseBlock(pr.body);
    if (rec) previous.push(rec);
  } catch (e) {
    console.error(`PR 本文の記録を使いません: ${(e as Error).message}`);
  }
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
/** 流す崩れの検査の引数。全ページなら名前を渡さない（どの崩れにも合わなかった許可が出る） */
const layoutRuns = toRuns(pending).map((r) => {
  const pages = Object.keys(r.pages);
  return [
    ...(pages.length === allPages.length ? [] : pages),
    '--width',
    r.w.join(','),
    ...(parArg ? ['--par', parArg] : []),
  ];
});
for (const a of layoutRuns) console.log(`流す検査: bun run layout ${a.join(' ')}`);
if (dryRun) process.exit(0);

/* ---------- 同時に走らせない ---------- */
const lockDir = resolve(ROOT, git(['rev-parse', '--git-common-dir']).trim(), 'local-checks.lock');
const pidOf = (dir: string): number => {
  try {
    return Number(readFileSync(join(dir, 'pid'), 'utf8'));
  } catch {
    return 0;
  }
};
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}
const held = (e: unknown): boolean =>
  ['EEXIST', 'ENOTEMPTY', 'EPERM'].includes((e as NodeJS.ErrnoException).code ?? '');

/**
 * リポジトリのすべての worktree で共有するロック。取れるまで待つ。終わると外れる。
 * PID を書いたフォルダを作ってから名前を付け替えるので、ロックはいつも PID を持つ（中身のあるフォルダへは付け替えられない）
 */
function lock(): void {
  let told = false;
  for (;;) {
    const mine = `${lockDir}.${process.pid}`;
    mkdirSync(mine, { recursive: true });
    writeFileSync(join(mine, 'pid'), String(process.pid));
    try {
      renameSync(mine, lockDir);
      let released = false;
      process.on('exit', () => {
        // 自分のロックだけを 1 度だけ外す
        if (!released && pidOf(lockDir) === process.pid) rmSync(lockDir, { recursive: true, force: true });
        released = true;
      });
      for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(130));
      return;
    } catch (e) {
      rmSync(mine, { recursive: true, force: true });
      if (!held(e)) throw e;
    }
    const pid = pidOf(lockDir);
    if (pid && !alive(pid)) {
      // 終わったプロセスのロック。ほかの待ち手と取り合わないよう、自分の名前へ付け替えてから、中の PID を確かめて消す
      const stale = `${lockDir}.${process.pid}.stale`;
      try {
        renameSync(lockDir, stale);
        if (pidOf(stale) !== pid) renameSync(stale, lockDir);
        else rmSync(stale, { recursive: true, force: true });
      } catch {}
      continue;
    }
    if (!told) console.log(`ほかの worktree の local-checks（PID ${pid || '不明'}）が終わるのを待ちます`);
    told = true;
    sleepSync(WAIT_MS);
  }
}

/** 自分と、自分を起動したプロセスの PID */
function ancestors(table: Map<number, number>): Set<number> {
  const out = new Set<number>();
  for (let p = process.pid; p > 1 && !out.has(p); p = table.get(p) ?? 0) out.add(p);
  return out;
}
/**
 * local-checks を通さずに流している重い検査（bun run layout・style・behavior など）が終わるまで待つ（macOS・Linux）。
 * 待つのは始める前だけ。始めた後に別の端末で流した検査とは並ぶ
 */
function waitHeavy(): void {
  if (process.platform === 'win32') return;
  let told = false;
  for (;;) {
    const rows = (
      spawnSync('ps', ['-A', '-o', 'pid=', '-o', 'ppid=', '-o', 'command='], { encoding: 'utf8' }).stdout ?? ''
    )
      .split('\n')
      .map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l))
      .filter((m) => m !== null);
    const mine = ancestors(new Map(rows.map((m) => [Number(m[1]), Number(m[2])])));
    const others = rows.filter((m) => HEAVY.test(m[3]) && !mine.has(Number(m[1]))).map((m) => `${m[1]} ${m[3]}`);
    if (!others.length) return;
    if (!told) console.log(`ほかの重い検査が終わるのを待ちます:\n  ${others.join('\n  ')}`);
    told = true;
    sleepSync(WAIT_MS);
  }
}

/** コマンドを流す。失敗したら記録を出さずに終わる */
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
  // bun.lock を変えたブランチで、前の依存のまま調べないように入れ直す
  run('bun', ['install', '--frozen-lockfile']);
  run('bun', ['run', 'build']);
  for (const a of layoutRuns) run('bun', ['run', 'layout', ...a]);
  // 流している間に版が変わっていないこと
  needClean();
  if (git(['rev-parse', 'HEAD']).trim() !== head) {
    console.error('流している間に HEAD が変わりました。記録は出しません。もう一度流してください');
    process.exit(1);
  }
}

/* ---------- 記録 ---------- */
const block = formatBlock(scope, head);
writeFileSync(statePath, JSON.stringify(parseBlock(block)));
if (pr) {
  // 流している間に本文を書き換えていることがあるので、差し替える直前に読み直す
  const now = prBody(pr.number);
  if (!now) {
    console.error(`PR #${pr.number} の本文を読めませんでした。次のブロックを本文に貼ってください:\n\n${block}`);
    process.exit(1);
  }
  const tmp = mkdtempSync(join(tmpdir(), 'local-checks-'));
  const file = join(tmp, 'body.md');
  let status: number | null = 1;
  try {
    writeFileSync(file, replaceBlock(now.body, block));
    console.log(`$ gh pr edit ${pr.number} --body-file ${file}`);
    status = spawnSync('gh', ['pr', 'edit', String(pr.number), '--body-file', file], {
      cwd: ROOT,
      stdio: 'inherit',
    }).status;
  } catch (e) {
    console.error((e as Error).message);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  if (status !== 0) {
    console.error(`PR #${pr.number} の本文を差し替えられませんでした。次のブロックを本文に貼ってください:\n\n${block}`);
    process.exit(1);
  }
  console.log(`PR #${pr.number} の本文の記録を差し替えました`);
} else {
  console.log('\nPR 本文に次のブロックを貼ってください（--update-pr で差し替えもできます）:\n');
  console.log(block);
}
