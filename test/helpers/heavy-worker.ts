/**
 * test/scripts/heavy-lock.test.ts が bun で起動するプロセス。重い処理のロックを取り、起きたことを標準出力へ書く。
 *   bun heavy-worker.ts <名前> <持つ時間 ms> [nest|yield <譲る上限 ms>|run]
 */
import { spawnSync } from 'node:child_process';
import { takeHeavy } from '../../scripts/lib/heavy-lock';
import { runHeld } from '../../scripts/lib/heavy-run';
import { sleepSync } from '../../scripts/lib/sleep';

const [name = '', ms = '0', mode, limit] = process.argv.slice(2);
const say = (s: string) => process.stdout.write(`${name} ${s}\n`);
let release = takeHeavy({ what: name, pollMs: 20 });
say(release ? 'take' : 'inherit');
if (mode === 'run') {
  /* 本体は孫で動く（bun run が、さらに子を起動するのと同じ） */
  const body = `setTimeout(() => console.log('${name}-body done'), ${ms}); console.log('${name}-body start')`;
  const parent = `require('node:child_process').spawnSync(process.execPath, ['-e', ${JSON.stringify(body)}], { stdio: 'inherit' })`;
  process.exit((await runHeld(process.execPath, ['-e', parent], process.cwd())).code);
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
