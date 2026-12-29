/**
 * 重い処理を、ほかの worktree の重い処理が終わってから動かす。package.json の check・test・coverage・style などが呼ぶ。
 *
 *   bun scripts/heavy.ts <名前> [引数…]
 *
 * - ロックの仕組みは scripts/lib/heavy-lock.ts。数ファイルだけのテストと CI では、ロックを取らずに動かす
 * - ロックを待つのはこのプロセスで、本体はロックを取ってから起動する。前からある版の local-checks は、ロックを取った後に
 *   scripts/style.ts などのプロセスが終わるのを待つので、本体の中でロックを待つと、互いに待ち合って止まる
 * - build と layout は入れない。この 2 つの script は崩れの検査の指紋に入るので、変えると全ページの検査が要る。
 *   build は 10 秒ほどで終わる。layout は local-checks が前後に並ばないよう見張る（scripts/local-checks.ts の waitHeavy）
 */
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { constants } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARGS_ENV, heavyDir, holdFor, inherited, takeHeavy } from './lib/heavy-lock';
import { fewTests } from './lib/heavy-tests';
import { parsePs } from './lib/reap';
import { alive, holder } from './lib/repo-lock';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const node = (...args: string[]) => ['scripts/node.ts', ...args];
/** 名前 → 動かすスクリプトと、先に付ける引数 */
const COMMANDS: Record<string, string[]> = {
  check: node('astro', 'check'),
  test: node('vitest', 'run'),
  coverage: node('vitest', 'run', '--project', 'unit', '--coverage', '--maxWorkers=50%', '--testTimeout=120000'),
  /* 引数を確かめ終えたところで endIfArgsOnly を呼ぶもの */
  ...Object.fromEntries(
    ['loudness', 'audio-golden', 'layout-shift', 'behavior', 'style', 'shot-diff'].map((n) => [n, [`scripts/${n}.ts`]]),
  ),
};

const [name = '', ...args] = process.argv.slice(2);
const command = Object.hasOwn(COMMANDS, name) ? (COMMANDS[name] as string[]) : undefined;
if (!command) {
  console.error(`使い方: bun scripts/heavy.ts <${Object.keys(COMMANDS).join('|')}> [引数…]`);
  process.exit(2);
}
const argv = [...command, ...args];

/** test/ のテストのファイル（リポジトリからの道筋） */
const testFiles = () =>
  readdirSync(join(ROOT, 'test'), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.test.ts'))
    .map((f) => `test/${f.replaceAll('\\', '/')}`);
const light =
  (name === 'test' && fewTests(args, testFiles(), ROOT)) || (name === 'audio-golden' && args[0] === 'uncovered');

const dir = light ? null : heavyDir();
if (dir !== null && !inherited(dir)) {
  const h = holder(dir);
  /* 待つことになりそうなら、待った後で引数の誤りに気付かないよう、先に確かめる */
  if (h && alive(h) && command[0] !== 'scripts/node.ts') {
    const r = spawnSync(process.execPath, argv, {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, [ARGS_ENV]: '1' },
    });
    if (r.status !== 0) process.exit(r.status ?? 1);
  }
  takeHeavy({ what: name });
}

const child = spawn(process.execPath, argv, { cwd: ROOT, stdio: 'inherit' });
if (dir !== null && child.pid !== undefined) holdFor(child.pid);
/** 受けたシグナル。本体が後片付けをして 0 で終わっても、成功とは返さない */
let stopped: NodeJS.Signals | undefined;
/** 止められたら、孫（node.ts が動かす vitest など）まで伝える。残すと、ロックを外した後も動き続ける */
const stop = (sig: NodeJS.Signals): void => {
  stopped = sig;
  const out = spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,etime=,command='], { encoding: 'utf8' }).stdout ?? '';
  const table = parsePs(out);
  const tree = [child.pid as number];
  for (const pid of tree) tree.push(...table.filter((p) => p.ppid === pid).map((p) => p.pid));
  for (const pid of tree)
    try {
      process.kill(pid, sig);
    } catch {
      /* 先に終わった */
    }
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(sig, () => stop(sig));
child.on('error', (e) => {
  console.error(String(e));
  process.exit(1);
});
child.on('exit', (code, sig) => {
  const by = stopped ?? sig;
  process.exit(by ? 128 + (constants.signals[by] ?? 0) : (code ?? 1));
});
