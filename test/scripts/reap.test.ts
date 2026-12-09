import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Proc, parseEtime, parsePs, reapUnix } from '../../scripts/lib/reap';

describe('ps の出力を読む', () => {
  it('etime を分にする', () => {
    expect(parseEtime('00:30')).toBeCloseTo(0.5);
    expect(parseEtime('05:00')).toBe(5);
    expect(parseEtime('01:05:00')).toBe(65);
    expect(parseEtime('2-03:04:00')).toBe(2 * 1440 + 3 * 60 + 4);
    expect(parseEtime('???')).toBe(0);
  });

  it('PID・親・経過・コマンドラインに分ける（コマンドラインの空白は残す）', () => {
    const out = [
      '    1     0 06-19:18:35 /sbin/launchd',
      '  123   1    01:00 /Applications/Google Chrome.app/x --headless=new',
      '',
    ].join('\n');
    expect(parsePs(out)).toEqual([
      { pid: 1, ppid: 0, ageMin: 6 * 1440 + 19 * 60 + 18 + 35 / 60, command: '/sbin/launchd' },
      { pid: 123, ppid: 1, ageMin: 1, command: '/Applications/Google Chrome.app/x --headless=new' },
    ]);
  });
});

describe('止めるものを選ぶ', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'reap-test-')));
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const browser = (pid: number, dir: string, ageMin = 1, extra = ''): Proc => ({
    pid,
    ppid: 1,
    ageMin,
    command: `${chrome} --headless=new --remote-debugging-port=9300 --user-data-dir=${dir} --no-first-run ${extra}about:blank`,
  });
  const run = (procs: Proc[], opts = {}) => reapUnix({ dryRun: true, ...opts }, procs, tmp);

  it('起動したスクリプトが終わっているブラウザだけを止める', () => {
    const procs = [
      browser(10, `${tmp}/nanase-tools-style-o900-abc`),
      browser(11, `${tmp}/nanase-tools-style-o901-abc`),
      { pid: 901, ppid: 1, ageMin: 1, command: 'bun scripts/style.ts' },
    ];
    expect(run(procs)).toEqual(['止める対象: ヘッドレスブラウザ 10']);
  });

  it('名前に PID のないプロファイルは、経過時間で決める', () => {
    const procs = [browser(10, `${tmp}/other-old`, 90), browser(11, `${tmp}/other-new`, 5)];
    expect(run(procs)).toEqual(['止める対象: ヘッドレスブラウザ 10']);
    expect(run(procs, { minAgeMinutes: 1 })).toEqual([
      '止める対象: ヘッドレスブラウザ 10',
      '止める対象: ヘッドレスブラウザ 11',
    ]);
  });

  it('一時フォルダの外のプロファイル・ヘッドレスでないブラウザ・子のプロセスには触れない', () => {
    const procs = [
      browser(10, '/Users/someone/Library/Chrome', 999),
      {
        ...browser(11, `${tmp}/nanase-tools-x-o900-a`),
        command: `${chrome} --user-data-dir=${tmp}/nanase-tools-x-o900-a`,
      },
      {
        ...browser(12, `${tmp}/nanase-tools-x-o900-a`),
        command: `${chrome} Helper --type=renderer --headless --user-data-dir=${tmp}/nanase-tools-x-o900-a`,
      },
    ];
    expect(run(procs)).toEqual(['止めるプロセスはありません']);
  });

  it('Edge・Chromium も止める', () => {
    const edge = browser(10, `${tmp}/nanase-tools-x-o900-a`);
    edge.command = edge.command.replace(chrome, '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
    const chromium = browser(11, `${tmp}/nanase-tools-x-o900-b`);
    chromium.command = chromium.command.replace(chrome, '/usr/bin/chromium');
    expect(run([edge, chromium])).toEqual(['止める対象: ヘッドレスブラウザ 10', '止める対象: ヘッドレスブラウザ 11']);
  });

  it('worktree を渡したときだけ、そのパスを含む node・bun・deno を止める', () => {
    const wt = `${tmp}/wt`;
    const procs: Proc[] = [
      { pid: 20, ppid: 1, ageMin: 1, command: `node ${wt}/node_modules/.bin/astro dev` },
      { pid: 21, ppid: 1, ageMin: 1, command: `bun ${wt}-2/x.ts` },
      { pid: 22, ppid: 1, ageMin: 1, command: `/usr/bin/vim ${wt}/a.ts` },
      { pid: 23, ppid: 1, ageMin: 1, command: `deno run ${wt}` },
    ];
    expect(run(procs)).toEqual(['止めるプロセスはありません']);
    expect(run(procs, { worktree: wt })).toEqual(['止める対象: node 20', '止める対象: deno 23']);
  });

  it('自分と親は止めない', () => {
    const wt = `${tmp}/wt`;
    const procs: Proc[] = [
      { pid: 30, ppid: 1, ageMin: 1, command: `bun ${wt}/run.ts` },
      { pid: process.pid, ppid: 30, ageMin: 1, command: `bun ${wt}/reap.ts` },
    ];
    expect(run(procs, { worktree: wt })).toEqual(['止めるプロセスはありません']);
  });

  it('終わったスクリプトのプロファイルだけを消す対象にする（PID のない名前の置き場には触れない）', () => {
    const dead = 'nanase-tools-x-o2000000000-a';
    const used = 'nanase-tools-x-o2000000001-a';
    for (const n of [dead, used, `nanase-tools-x-o${process.pid}-a`, 'nanase-tools-moon', 'unrelated'])
      mkdirSync(`${tmp}/${n}`);
    const past = new Date(Date.now() - 2 * 3600_000);
    utimesSync(`${tmp}/nanase-tools-moon`, past, past);
    /* used は、起動したスクリプトが終わっていても、ブラウザが使っている間は消さない */
    expect(run([browser(10, `${tmp}/${used}`)])).toEqual(['止める対象: ヘッドレスブラウザ 10', `消す対象: ${dead}`]);
  });

  it('パスに空白があっても、プロファイルと node・bun・deno を見つける', () => {
    const dir = `${tmp}/with space/nanase-tools-x-o900-a`;
    const spaced = browser(10, dir);
    const rt: Proc = { pid: 20, ppid: 1, ageMin: 1, command: '/Users/First Last/.bun/bin/bun run dev /tmp/wt' };
    expect(run([spaced])).toEqual(['止める対象: ヘッドレスブラウザ 10']);
    expect(run([rt], { worktree: '/tmp/wt' })).toEqual(['止める対象: bun 20']);
  });
});
