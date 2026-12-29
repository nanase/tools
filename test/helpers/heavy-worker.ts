/**
 * test/scripts/heavy-lock.test.ts が bun で起動するプロセス。重い処理のロックを取り、起きたことを標準出力へ書く。
 *   bun heavy-worker.ts <名前> <持つ時間 ms> [nest|yield <譲る上限 ms>|orphan]
 */
import { spawn, spawnSync } from 'node:child_process';
import { holdFor, takeHeavy } from '../../scripts/lib/heavy-lock';
import { sleepSync } from '../../scripts/lib/sleep';

const [name = '', ms = '0', mode, limit] = process.argv.slice(2);
const say = (s: string) => process.stdout.write(`${name} ${s}\n`);
let release = takeHeavy({ what: name, pollMs: 20 });
say(release ? 'take' : 'inherit');
if (mode === 'orphan') {
  /* 本体を動かしたまま、持ち主だけが強制終了される */
  const child = spawn(process.execPath, ['-e', `setTimeout(() => console.log('${name}-body done'), ${ms})`], {
    stdio: 'inherit',
  });
  holdFor(child.pid as number);
  process.kill(process.pid, 'SIGKILL');
}
sleepSync(Number(ms));
if (mode === 'nest') spawnSync(process.execPath, [import.meta.filename, `${name}-child`, '0'], { stdio: 'inherit' });
if (mode === 'yield' && release) {
  say('yield');
  release();
  release = takeHeavy({ what: name, pollMs: 20, frontAfter: Number(limit) });
  say('back');
}
say('done');
