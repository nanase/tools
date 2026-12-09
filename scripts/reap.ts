/**
 * 取り残されたプロセスを止める。worktree を消せなくなる原因を取り除く。
 *
 *   bun run reap                            取り残されたヘッドレスブラウザだけ
 *   bun run reap -Worktree <パス>           その worktree の開発サーバなども
 *   bun run reap -DryRun                    止めずに一覧だけ出す
 *   bun run reap -MinAgeMinutes 30          使い手を確かめられないものを止める経過時間（既定 60 分）
 *
 * Windows は scripts/reap.ps1 に引数をそのまま渡す。macOS・Linux は scripts/lib/reap.ts が同じものを止める。
 * 引数の名前は大文字小文字とハイフンを区別しない（-DryRun も --dry-run も同じ）
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { failUsage } from './lib/cli';
import { reapUnix } from './lib/reap';

const args = process.argv.slice(2);

if (process.platform === 'win32') {
  const ps1 = fileURLToPath(new URL('reap.ps1', import.meta.url));
  const r = spawnSync(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1, ...args],
    {
      stdio: 'inherit',
    },
  );
  process.exit(r.status ?? 1);
}

function usage(msg?: string): never {
  failUsage('使い方:\n  bun run reap [-Worktree <パス>] [-DryRun] [-MinAgeMinutes <分>]', msg);
}
/* 引数の名前は reap.ps1（-Worktree など）と同じものを受けるので、behavior.ts の takeOpt（名前が固定）は使わない */
const key = (a: string) => a.replace(/^-+/, '').replaceAll('-', '').toLowerCase();
let worktree: string | undefined,
  minAgeMinutes: number | undefined,
  dryRun = false;
for (let i = 0; i < args.length; i++) {
  const a = args[i] as string;
  const value = () => args[++i] ?? usage(`${a} の値がありません`);
  if (!a.startsWith('-')) usage(`${a} は引数にできません`);
  else if (key(a) === 'worktree') worktree = value();
  else if (key(a) === 'minageminutes') {
    minAgeMinutes = Number(value());
    if (!Number.isFinite(minAgeMinutes) || minAgeMinutes < 0) usage(`${a} には 0 以上の数を渡してください`);
  } else if (key(a) === 'dryrun') dryRun = true;
  else usage(`${a} という引数はありません`);
}
for (const line of reapUnix({ worktree, minAgeMinutes, dryRun })) console.log(line);
