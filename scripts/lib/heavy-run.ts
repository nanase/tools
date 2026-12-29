/** 重い処理の本体を子プロセスで動かす。scripts/heavy.ts と scripts/local-checks.ts が使う */
import { spawn, spawnSync } from 'node:child_process';
import { constants } from 'node:os';
import { holdFor } from './heavy-lock';
import { parsePs } from './reap';

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/**
 * 本体を動かし、終わるまで待つ。
 *
 * - ロックを持っていれば、本体の PID をロックに書く。このプロセスだけが強制終了されても、本体が終わるまで引き取られない
 * - 止められたら、孫（bun run や node.ts が動かすもの）まで伝える。残すと、ロックを外した後も動き続ける
 *
 * stopped は、止められたときの終了コード（128 + シグナルの番号）。本体が後片付けをして 0 で終わっても、成功とは返さない
 */
export function runHeld(cmd: string, args: string[], cwd: string): Promise<{ code: number; stopped: number | null }> {
  const child = spawn(cmd, args, { cwd, stdio: 'inherit' });
  if (child.pid !== undefined) holdFor(child.pid);
  let by: NodeJS.Signals | null = null;
  const stop = (sig: NodeJS.Signals): void => {
    by = sig;
    if (child.pid === undefined) return;
    const out = spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,etime=,command='], { encoding: 'utf8' }).stdout ?? '';
    const table = parsePs(out);
    const tree = [child.pid];
    for (const pid of tree) tree.push(...table.filter((p) => p.ppid === pid).map((p) => p.pid));
    for (const pid of tree)
      try {
        process.kill(pid, sig);
      } catch {
        /* 先に終わった */
      }
  };
  for (const sig of SIGNALS) process.on(sig, stop);
  return new Promise((ok) => {
    const end = (code: number | null, sig: NodeJS.Signals | null) => {
      for (const s of SIGNALS) process.off(s, stop);
      const last = by ?? sig;
      const stopped = last ? 128 + (constants.signals[last] ?? 0) : null;
      ok({ code: stopped ?? code ?? 1, stopped });
    };
    child.on('error', (e) => {
      console.error(String(e));
      end(1, null);
    });
    child.on('exit', end);
  });
}
