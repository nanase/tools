/**
 * 重いブラウザの検査をローカルで流し、PR 本文に貼る記録を出す。CI は記録と範囲を照らすだけで、ブラウザを起動しない。
 * 使い方は DEVELOPMENT.md の「ローカルの検査の記録」
 *
 *   bun run local-checks                 範囲を計算して崩れの検査を流し、記録を出す
 *     --update-pr                        今のブランチの PR の本文の記録を差し替える（gh pr edit）
 *     --all                              全ページを調べる
 *     --dry-run                          範囲と、流す検査だけを出す
 *     --par 4                            bun run layout の --par
 *     --minutes 110                      この時間 [分] に収まる分だけを流す。残りは、もう一度流すと続きから始まる
 *   bun run local-checks verify --base <rev> --body-file <file>
 *                                        照らすだけ（CI が使う）。範囲は <rev> から分かれた点と HEAD で決める
 *
 * - 範囲とハッシュは scripts/local-checks-scope.ts、記録の形は scripts/local-checks-record.ts
 * - 調べるのはコミットしたバージョン。作業ツリーに変更があれば止まる
 * - 範囲はページと単位（本文・メニュー）の組。メニューだけが要るページは、崩れの検査をメニューの状態だけで流す
 * - 前に記録したページと単位（この worktree で前に流したもの。--update-pr では PR 本文の記録も）のうち、
 *   ハッシュと幅が今も合うものは実行し直さない
 * - 検査はページの組に分けて順に流し（scripts/local-checks-plan.ts）、組が終わるたびに記録する。
 *   途中で止めても、次は続きから流す。PR 本文に貼るブロックは、範囲がすべてそろったときだけ出す
 * - 重い処理は、同じリポジトリのほかの worktree と同時に走らせない（scripts/lib/heavy-lock.ts）。ロックは来た順に取る
 * - 組が終わるたびに、ほかの重い処理へ順番を譲る（YIELD_MS まで）。local-checks どうしは、終わるまで次を待たせる
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failUsage, takeFlag, takeOpt } from './lib/cli';
import { git as gitIn, gitTree as gitTreeIn } from './lib/git-tree';
import { sharedPath, takeHeavy, takeInOrder } from './lib/heavy-lock';
import { heavyProcesses } from './lib/heavy-processes';
import { runHeld } from './lib/heavy-run';
import { readTimes } from './lib/page-times';
import { parsePs } from './lib/reap';
import { sleepSync } from './lib/sleep';
import { commonPages, mainDecision } from './local-checks-main';
import { type Chunk, minutesFor, planChunks, runChunks } from './local-checks-plan';
import {
  checkRecord,
  formatBlock,
  type LocalRecord,
  layoutJobs,
  locateBlock,
  mergeRecords,
  parseBlock,
  type Run,
  replaceBlock,
  toRuns,
  unmet,
  verify,
} from './local-checks-record';
import {
  DEFAULT_WIDTHS,
  describePages,
  explainScope,
  groupsOf,
  type Need,
  pageHashes,
  pagesOf,
  RELATED_FILE,
  type ScopeOpts,
  scopeOf,
  type Tree,
  UNIT_JA,
} from './local-checks-scope';
import { representativeSummary, selectScope } from './local-checks-selection';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/** 組が終わるたびに、ほかの重い処理へ譲る時間の上限 [ms]。過ぎたら、動いている 1 件の次に戻る */
const YIELD_MS = 5 * 60_000;
/** ロックを取らない検査を待つ間隔 [ms] */
const WAIT_MS = 10_000;

function usage(msg?: string): never {
  failUsage(
    '使い方:\n  bun run local-checks [--update-pr] [--dry-run] [--all] [--par N] [--minutes N]\n' +
      '  bun run local-checks verify --base <rev> --body-file <file>\n' +
      '  bun run local-checks main [--dry-run] [--mark] [--par N] [--minutes N]',
    msg,
  );
}

/* ---------- git ---------- */
const git = (args: string[]): string => gitIn(ROOT, args);
const gitTree = (rev: string): Tree => gitTreeIn(ROOT, rev);
const mergeBase = (rev: string): string => git(['merge-base', rev, 'HEAD']).trim();
/** 範囲の計算の設定。関連ツールの選び方は、いま動いているバージョン（作業ツリー）と同じバージョンでだけ絞る */
const OPTS: ScopeOpts = { related: readFileSync(resolve(ROOT, RELATED_FILE), 'utf8') };

/** 範囲を計算する */
function scopeFrom(base: string, all = false, head = gitTree('HEAD')) {
  return selectScope(gitTree(base), head, OPTS, all);
}

/** 範囲に入った理由の行 */
function printWhy(scope: Map<string, Need>, allPages: readonly string[]): void {
  const lines = explainScope(scope, allPages);
  if (lines.length) console.log(`範囲に入った理由（指紋の変わったファイル）:\n  ${lines.join('\n  ')}`);
}

/* ---------- 照合（CI） ---------- */
const args = process.argv.slice(2);
if (args[0] === 'verify') {
  args.shift();
  const base = takeOpt(args, '--base', usage);
  const bodyFile = takeOpt(args, '--body-file', usage);
  if (!base || !bodyFile) usage('--base と --body-file を渡してください');
  if (args.length) usage(`${args[0]} は使えません`);
  const selection = scopeFrom(mergeBase(base));
  const { scope } = selection;
  const summary = representativeSummary(selection);
  if (summary) console.log(summary);
  const v = verify(scope, readFileSync(bodyFile, 'utf8'));
  for (const l of v.lines) (v.ok ? console.log : console.error)(l);
  if (scope.size) {
    const only = (n: Need) => (n.units.normal === undefined ? `${UNIT_JA.menu}:` : '');
    console.log(`範囲: ${[...scope].map(([p, n]) => `${p}(${only(n)}${n.widths.join(',')})`).join(' ')}`);
    printWhy(scope, pagesOf(gitTree('HEAD')));
  }
  process.exit(v.ok ? 0 : 1);
}

/* ---------- ローカルで流す ---------- */
const isMain = args[0] === 'main';
if (isMain) args.shift();
const mark = takeFlag(args, '--mark');
const updatePr = takeFlag(args, '--update-pr');
const dryRun = takeFlag(args, '--dry-run');
const all = takeFlag(args, '--all');
const parArg = takeOpt(args, '--par', usage);
if (parArg !== undefined && !/^[1-9]\d*$/.test(parArg)) usage('--par には 1 以上の整数を渡してください');
const minArg = takeOpt(args, '--minutes', usage);
if (minArg !== undefined && !/^[1-9]\d*$/.test(minArg)) usage('--minutes には 1 以上の整数を渡してください');
if (args.length) usage(`${args[0]} は使えません`);
if ((!isMain && mark) || (isMain && (updatePr || all))) usage('このオプションは使えません');

/** 作業ツリーに変更がない（追跡していないファイルも含む）ことを確かめる */
function needClean(): void {
  const s = git(['status', '--porcelain', '--untracked-files=normal']).trim();
  if (s) {
    console.error(`作業ツリーに、コミットしていない変更があります。コミットしてから流してください:\n${s}`);
    process.exit(2);
  }
}

/** コマンドを流す。失敗したら記録を出さずに終わる */
async function run(cmd: string, cmdArgs: string[]): Promise<void> {
  console.log(`$ ${cmd} ${cmdArgs.join(' ')}`);
  const { code, stopped } = await runHeld(cmd, cmdArgs, ROOT);
  if (code === 0) return;
  console.error(`${cmd} ${cmdArgs.join(' ')} が失敗しました（終了コード ${code}）。記録は出しません`);
  process.exit(stopped ?? 1);
}

needClean();
const head = git(['rev-parse', 'HEAD']).trim();
if (isMain && head !== git(['rev-parse', 'origin/main']).trim()) {
  console.error('HEAD が origin/main と同じコミットではありません。main を更新してから実行してください');
  process.exit(2);
}
if (!isMain && spawnSync('git', ['fetch', '--quiet', 'origin', 'main'], { cwd: ROOT, stdio: 'inherit' }).status !== 0)
  console.error('origin の main を取りに行けませんでした。手元の origin/main で範囲を決めます');
const mainPath = resolve(ROOT, git(['rev-parse', '--git-common-dir']).trim(), 'layout-main.json');
const mainLock = sharedPath('local-checks.run.lock');
if (isMain && !dryRun && mainLock) {
  takeInOrder(mainLock, { what: 'local-checks main', label: 'ほかの local-checks が終わるのを待ちます' });
  needClean();
  if (git(['rev-parse', 'HEAD']).trim() !== head || git(['rev-parse', 'origin/main']).trim() !== head) {
    console.error('待っている間に HEAD または origin/main が変わりました');
    process.exit(2);
  }
}
const headTree = gitTree('HEAD');
const allPages = pagesOf(headTree);
let selection: ReturnType<typeof selectScope>;
let decision: ReturnType<typeof mainDecision> = 'scope';
if (isMain) {
  let previousCommit: string | null = null;
  try {
    const record = JSON.parse(readFileSync(mainPath, 'utf8')) as { commit?: unknown; at?: unknown };
    if (typeof record.commit === 'string' && /^[a-f0-9]{40,64}$/.test(record.commit) && typeof record.at === 'string')
      previousCommit = record.commit;
  } catch {
    /* 記録がなければ全ページ */
  }
  const ancestor =
    previousCommit !== null &&
    spawnSync('git', ['merge-base', '--is-ancestor', previousCommit, head], { cwd: ROOT }).status === 0;
  const baseTree = ancestor && previousCommit ? gitTree(previousCommit) : headTree;
  const groups: [ReturnType<typeof groupsOf>, ReturnType<typeof groupsOf>] = [
    groupsOf(baseTree, OPTS),
    groupsOf(headTree, OPTS),
  ];
  const full = scopeOf(baseTree, headTree, OPTS, groups);
  const common = commonPages(baseTree, headTree, full, groups);
  decision = mainDecision(previousCommit !== null, ancestor, common.length);
  const scope =
    decision === 'all'
      ? new Map(
          [...pageHashes(headTree, groups[1])].map(([p, units]) => [
            p,
            { units, widths: [...DEFAULT_WIDTHS], why: null },
          ]),
        )
      : full;
  selection = { scope, reps: [], skipped: [], unreached: groups[1].unreached };
  console.log(
    decision === 'all'
      ? '前回の合格記録がないか祖先ではないため、全ページを調べます'
      : `共通の変更が理由のページ: ${common.length} ページ`,
  );
} else selection = scopeFrom(mergeBase('origin/main'), all, headTree);
const { scope, unreached } = selection;
const summary = representativeSummary(selection);
/** main の合格記録を置き換える */
function markMain(): void {
  const tmp = `${mainPath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ commit: head, at: new Date().toISOString() }));
  renameSync(tmp, mainPath);
}
if (isMain && mark) {
  console.log(`${scope.size} ページを合格とみなします${dryRun ? '（記録は書きません）' : ''}`);
  if (!dryRun) markMain();
  process.exit(0);
}
if (isMain && decision === 'skip') {
  console.log('共通の変更が理由のページは 20 以下のため、流す必要はありません');
  process.exit(0);
}
if (unreached.length)
  console.error(
    `どのページからも import でたどれない src/ のファイルがあるので、全ページに効くとみなします（bun run test も落ちます）:\n  ${unreached.join('\n  ')}`,
  );

/** この worktree で前に流した分の記録 */
const statePath = resolve(ROOT, git(['rev-parse', '--git-path', 'local-checks.json']).trim());
function readState(): LocalRecord | null {
  if (!existsSync(statePath)) return null;
  try {
    return checkRecord(JSON.parse(readFileSync(statePath, 'utf8')));
  } catch {
    console.error(`前の記録（${statePath}）が読めないので使いません`);
    return null;
  }
}
/** 記録に書き足す。書いている途中で止められても前の記録が壊れないよう、別名に書いてから置き換える */
function addState(runs: readonly Run[]): void {
  const tmp = `${statePath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(mergeRecords(readState(), runs)));
  renameSync(tmp, statePath);
}
const recorded = readState();
const previous: LocalRecord[] = recorded ? [recorded] : [];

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

/** 流すページと単位（前の記録で足りるものを除く） */
const pending = unmet(scope, previous);
const done = [...scope.keys()].filter((p) => !pending.has(p));

/** ページの数え方。単位ごとに分けて出す */
const describe = (m: Map<string, Need>): string =>
  (['normal', 'menu'] as const)
    .map((u) => [u, [...m].filter(([, n]) => n.units[u] !== undefined).map(([p]) => p)] as const)
    .filter(([, ps]) => ps.length)
    .map(([u, ps]) => `${UNIT_JA[u]} ${describePages(ps, allPages)}`)
    .join('、');
console.log(`範囲: ${scope.size ? describe(scope) : 'なし（描画に関わるファイルの変更がない）'}`);
printWhy(scope, allPages);
if (summary) console.log(summary);
if (dryRun && summary)
  console.log(`代表のページ: ${selection.reps.join('、')}。調べないページ: ${selection.skipped.length} ページ`);
if (done.length) console.log(`前の記録で足りるページ: ${describePages(done, allPages)}`);
const partly = [...pending].filter(
  ([p, n]) => Object.keys(n.units).length < Object.keys(scope.get(p)?.units ?? {}).length,
);
if (partly.length)
  console.log(
    `前の記録で一部の単位が足りるページ: ${describePages(
      partly.map(([p]) => p),
      allPages,
    )}`,
  );
/** ページごとの所要時間の記録。scripts/layout.ts が書く */
const times = readTimes(resolve(ROOT, git(['rev-parse', '--git-common-dir']).trim(), 'layout-times.json'));
/** 流す検査。scripts/layout.ts の --par の既定は 4 */
const plan = (pages: Map<string, Need>): Chunk[] => planChunks(layoutJobs(pages), times, Number(parArg ?? 4));
const planned = plan(pending);
const layoutArgs = (c: Chunk): string[] => [
  ...c.pages,
  '--width',
  c.widths.join(','),
  ...(c.states ? ['--state', c.states.join(',')] : []),
  ...(parArg ? ['--par', parArg] : []),
];
const minutes = (ms: number): string => `約 ${Math.max(1, Math.round(ms / 60_000))} 分`;
for (const [i, c] of planned.entries())
  console.log(`流す検査 ${i + 1}/${planned.length}（${minutes(c.ms)}）: bun run layout ${layoutArgs(c).join(' ')}`);
if (dryRun) process.exit(0);
/** いちばん短い組も制限時間に収まらなければ、始めずに終わる */
const shortest = planned.at(-1);
if (minArg !== undefined && shortest && minutesFor(shortest) > Number(minArg)) {
  console.error(`どの組も ${minArg} 分に収まらない見込みです。--minutes を ${minutesFor(shortest)} 以上にしてください`);
  process.exit(3);
}

/* ---------- 同時に走らせない ---------- */
/**
 * ロックを取らずに流している検査（単独の bun run layout と、ロックを入れる前の版）が終わるまで待つ（macOS・Linux）。
 * ロックを待っている処理は scripts/heavy.ts として見えるので、ここでは待たない（待つと、互いに待ち合って止まる）
 */
function waitHeavy(): void {
  if (process.platform === 'win32') return;
  let told = '';
  for (;;) {
    const out = spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,etime=,command='], { encoding: 'utf8' }).stdout ?? '';
    const others = heavyProcesses(parsePs(out), process.pid);
    if (!others.length) return;
    const list = others.map((p) => `PID ${p.pid}（${Math.round(p.ageMin)} 分経過） ${p.command.slice(0, 200)}`);
    if (others.map((p) => p.pid).join() !== told)
      console.error(`ロックを取らない検査が終わるのを待ちます:\n  ${list.join('\n  ')}`);
    told = others.map((p) => p.pid).join();
    sleepSync(WAIT_MS);
  }
}

/** dist のファイルの名前と中身のハッシュ */
function distHash(): string {
  const dist = join(ROOT, 'dist');
  const h = createHash('sha256');
  const files = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .sort();
  for (const f of files) h.update(`${f}\0`).update(readFileSync(f));
  return h.digest('hex');
}

if (pending.size) {
  // local-checks どうしは、組の途中で入れ替わらないよう、別のロックで全体を 1 つずつにする
  const runLock = sharedPath('local-checks.run.lock');
  if (runLock && !isMain)
    takeInOrder(runLock, { what: 'local-checks', label: 'ほかの local-checks が終わるのを待ちます' });
  let releaseHeavy = takeHeavy({ what: 'local-checks' });
  waitHeavy();
  // 待っている間に、同じ worktree の別の local-checks が記録した分を除く
  const state = readState();
  const rest = unmet(pending, state ? [state] : []);
  const chunks = plan(rest);
  if (rest.size < pending.size) console.log(`待っている間に記録されたページを除き、${chunks.length} 組を流します`);
  // bun.lock を変えたブランチで、前の依存のまま調べないように入れ直す。ほかの local-checks を待ってから行う
  await run('bun', ['install', '--frozen-lockfile']);
  await run('bun', ['run', 'build']);
  const built = distHash();
  /** 調べる中身が、ビルドした直後から変わっていないこと */
  const check = () => {
    needClean();
    const changed = git(['rev-parse', 'HEAD']).trim() !== head ? 'HEAD' : distHash() !== built ? 'dist' : '';
    if (!changed) return;
    console.error(`流している間に ${changed} が変わりました。前の組までの記録は残っています。もう一度流してください`);
    process.exit(1);
  };
  const left = await runChunks(chunks, {
    elapsed: () => performance.now(),
    limit: minArg === undefined ? null : Number(minArg) * 60_000,
    run: async (c) => {
      console.log(`検査 ${chunks.indexOf(c) + 1}/${chunks.length}（${minutes(c.ms)}）`);
      if (!isMain) await run('bun', ['run', 'layout', ...layoutArgs(c)]);
      else {
        const dir = mkdtempSync(join(tmpdir(), 'local-checks-main-'));
        const file = join(dir, 'layout.json');
        const cmdArgs = ['run', 'layout', ...layoutArgs(c), '--json', file];
        console.log(`$ bun ${cmdArgs.join(' ')}`);
        const result = await runHeld('bun', cmdArgs, ROOT);
        if (result.code !== 0) {
          let failedPages: string[] = [];
          try {
            const report = JSON.parse(readFileSync(file, 'utf8')) as {
              violations: { page: string }[];
              failed: string[];
            };
            failedPages = [
              ...new Set([
                ...report.violations.map((v) => v.page),
                ...c.pages.filter((p) => report.failed.some((f) => f.startsWith(`${p} `) || f.startsWith(`${p}:`))),
              ]),
            ];
          } catch {
            /* 結果が読めなければ組のページすべてを出す */
          }
          if (!failedPages.length) failedPages = c.pages;
          for (const p of failedPages) {
            const why = scope.get(p)?.why;
            console.error(
              `${p} の理由: ${why ? [...new Set([...why.normal, ...why.menu])].join('、') || '変更なし' : '新しいページまたは全ページ'}`,
            );
          }
          rmSync(dir, { recursive: true, force: true });
          process.exit(result.stopped ?? 1);
        }
        rmSync(dir, { recursive: true, force: true });
      }
    },
    check,
    // 譲っている間に中身が変わっていたら、続きを流さずに止まる
    yieldTurn: () => {
      if (!releaseHeavy) return;
      releaseHeavy();
      releaseHeavy = takeHeavy({
        what: 'local-checks',
        label: 'ほかの重い処理へ順番を譲ります',
        frontAfter: YIELD_MS,
      });
      waitHeavy();
      check();
    },
    save: (c) => addState(toRuns(new Map(c.pages.map((p) => [p, rest.get(p) as Need])))),
  });
  if (left.length) {
    const pages = left.reduce((n, c) => n + c.pages.length, 0);
    console.log(
      `\n${minArg} 分に収まらない見込みの ${left.length} 組（${pages} ページ）が残っています。同じコマンドをもう一度流すと、続きから始まります`,
    );
    if (left.length === chunks.length)
      console.error(
        `ロックを待つ間に時間を使い、1 組も流せませんでした。いちばん短い組には、待ち時間のほかに ${minutesFor(chunks.at(-1) as Chunk)} 分が要ります`,
      );
    process.exit(3);
  }
}

/* ---------- 記録 ---------- */
if (isMain) {
  needClean();
  if (git(['rev-parse', 'HEAD']).trim() !== head || git(['rev-parse', 'origin/main']).trim() !== head) {
    console.error('HEAD または origin/main が変わったため、記録しません');
    process.exit(1);
  }
  markMain();
  console.log(`main の合格を ${head.slice(0, 7)} で記録しました`);
  process.exit(0);
}
const block = formatBlock(scope, head, summary);
addState(toRuns(scope));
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
    const next = replaceBlock(now.body, block);
    // 差し替えた本文から、同じ記録が読めることを確かめてから送る
    if (JSON.stringify(parseBlock(next)) !== JSON.stringify(parseBlock(block)))
      throw new Error('差し替えた本文から記録を読み直せません');
    writeFileSync(file, next);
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
