/** 動いているプロセスの一覧から、ブラウザの重い検査を探す（scripts/local-checks.ts） */
import type { Proc } from './reap';

/**
 * bun が scripts/ の検査を動かしているプロセス。実行ファイルと最初の引数で見分ける。
 * コマンドラインのどこかに名前があるだけのもの（検査の名前を引数に含むシェルや、記録を見る道具）は数えない
 */
const CHECK =
  /^(?:\S*[\\/])?bun(?:\.exe)? (?:run )?(?:\S*[\\/])?scripts[\\/](?:layout|style|behavior|audio-golden|layout-shift|loudness|shot-diff)\.ts(?:\s|$)/;

/** self と、self を起動したプロセスのほかで動いている検査 */
export function heavyProcesses(table: readonly Proc[], self: number): Proc[] {
  const parent = new Map(table.map((p) => [p.pid, p.ppid]));
  const mine = new Set<number>();
  for (let p = self; p > 1 && !mine.has(p); p = parent.get(p) ?? 0) mine.add(p);
  return table.filter((p) => CHECK.test(p.command) && !mine.has(p.pid));
}
