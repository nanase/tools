import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeHolder, HEAVY_ENV, heavyDir, inherited } from '../../scripts/lib/heavy-lock';
import { heavyProcesses } from '../../scripts/lib/heavy-processes';
import { fewTests } from '../../scripts/lib/heavy-tests';
import { holder, tryLock } from '../../scripts/lib/repo-lock';

const WORKER = fileURLToPath(new URL('../helpers/heavy-worker.ts', import.meta.url));

let root: string, dir: string;
/** 起きたことを、起きた順に */
let log: string[];
let children: ChildProcess[];
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'heavy-lock-'));
  dir = join(root, 'lock');
  log = [];
  children = [];
});
afterEach(() => {
  for (const c of children) c.kill('SIGKILL');
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

/** ロックを取るプロセスを起動する。標準エラー（待っている間の表示）も log に入れる */
function worker(args: string[], env: Record<string, string> = {}) {
  const { [HEAVY_ENV]: _, CI: __, ...rest } = process.env;
  const p = spawn('bun', [WORKER, ...args], { env: { ...rest, TOOLS_HEAVY_DIR: dir, ...env } });
  children.push(p);
  for (const s of [p.stdout, p.stderr]) s.on('data', (d: Buffer) => log.push(...d.toString().trim().split('\n')));
  return { p, done: new Promise<number | null>((ok) => p.on('close', ok)) };
}
const seen = (s: string) => vi.waitFor(() => expect(log.join('\n')).toContain(s), { timeout: 10_000 });
/** 待っている側の表示を除いたもの */
const events = () => log.filter((l) => !l.includes('待ち'));

describe('重い処理のロック（実際のプロセス）', () => {
  it('来た順に 1 つずつ動き、待つ側は相手の名前と経過時間を出す', async () => {
    const a = worker(['a', '800']);
    await seen('a take');
    const b = worker(['b', '0']);
    await seen('先に待っているもの: 0 件');
    const c = worker(['c', '0']);
    await seen('先に待っているもの: 1 件');
    expect(await Promise.all([a.done, b.done, c.done])).toEqual([0, 0, 0]);
    expect(events()).toEqual(['a take', 'a done', 'b take', 'b done', 'c take', 'c done']);
    expect(log.find((l) => l.includes('待ち'))).toMatch(/実行中: a（.+・PID \d+・0 分経過）/);
    expect(existsSync(dir)).toBe(false);
    expect(readdirSync(`${dir}.queue`)).toEqual([]);
  });

  it('親が取っていれば、子は取り直さずに進む', async () => {
    expect(await worker(['a', '0', 'nest']).done).toBe(0);
    expect(log).toEqual(['a take', 'a-child inherit', 'a-child done', 'a done']);
  });

  it('持ち主が強制終了されたら、次が引き取る', async () => {
    const a = worker(['a', '60000']);
    await seen('a take');
    const b = worker(['b', '0']);
    await seen('先に待っているもの: 0 件');
    a.p.kill('SIGKILL');
    expect(await b.done).toBe(0);
    expect(events()).toEqual(['a take', 'b take', 'b done']);
  });

  it('持ち主だけが強制終了され、本体が動いていれば、終わるまで待つ', async () => {
    const a = worker(['a', '1500', 'run']);
    await seen('a-body start');
    a.p.kill('SIGKILL');
    const b = worker(['b', '0']);
    await Promise.all([a.done, b.done]);
    expect(events()).toEqual(['a take', 'a-body start', 'a-body done', 'b take', 'b done']);
  });

  it('持ち主だけに終了のシグナルが届いたら、本体も止めてから外し、成功とは返さない', async () => {
    const a = worker(['a', '60000', 'run']);
    await seen('a-body start');
    const b = worker(['b', '0']);
    await seen('先に待っているもの: 0 件');
    a.p.kill('SIGTERM');
    expect(await Promise.all([a.done, b.done])).toEqual([143, 0]);
    expect(events()).toEqual(['a take', 'a-body start', 'b take', 'b done']);
  });

  it('排他用のフォルダが残っていたら、直し方を出して止まる', async () => {
    mkdirSync(`${dir}.mutex`);
    expect(await worker(['a', '0']).done).not.toBe(0);
    expect(log.join('\n')).toContain(`rmdir '${dir}.mutex'`);
    expect(existsSync(dir)).toBe(false);
  });

  it('待っている間に強制終了されたものは、順番から外れる', async () => {
    const a = worker(['a', '800']);
    await seen('a take');
    const b = worker(['b', '0']);
    await seen('先に待っているもの: 0 件');
    b.p.kill('SIGKILL');
    await b.done;
    const c = worker(['c', '0']);
    expect(await Promise.all([a.done, c.done])).toEqual([0, 0]);
    expect(events()).toEqual(['a take', 'a done', 'c take', 'c done']);
  });

  it('譲ると先に待っていたものが動き、上限の内なら全部が終わってから戻る', async () => {
    const a = worker(['a', '800', 'yield', '60000']);
    await seen('a take');
    const b = worker(['b', '0']);
    await seen('先に待っているもの: 0 件');
    const c = worker(['c', '0']);
    await seen('先に待っているもの: 1 件');
    await Promise.all([a.done, b.done, c.done]);
    expect(events()).toEqual(['a take', 'a yield', 'b take', 'b done', 'c take', 'c done', 'a back', 'a done']);
  });

  it('譲る上限を過ぎたら、動いている 1 件の次に戻る', async () => {
    const a = worker(['a', '800', 'yield', '200']);
    await seen('a take');
    const b = worker(['b', '600']);
    await seen('先に待っているもの: 0 件');
    const c = worker(['c', '0']);
    await seen('先に待っているもの: 1 件');
    await Promise.all([a.done, b.done, c.done]);
    expect(events()).toEqual(['a take', 'a yield', 'b take', 'b done', 'a back', 'a done', 'c take', 'c done']);
  });

  it('CI ではロックを取らない', () => {
    vi.stubEnv('TOOLS_HEAVY_DIR', undefined);
    vi.stubEnv('CI', 'true');
    expect(heavyDir()).toBeNull();
  });
});

describe('持ち主の見分け', () => {
  it('放した後の親の PID と、別の持ち主は信じない', () => {
    vi.stubEnv(HEAVY_ENV, String(process.pid));
    expect(inherited(dir)).toBe(false);
    tryLock(dir, process.ppid);
    expect(inherited(dir)).toBe(false);
    vi.stubEnv(HEAVY_ENV, String(process.ppid));
    expect(inherited(dir)).toBe(true);
  });

  it('中身を書かない相手は、PID と経過時間だけを出す', () => {
    mkdirSync(dir);
    writeFileSync(`${dir}/pid`, '42');
    expect(holder(dir)).toBe(42);
    expect(describeHolder(dir, 42, Date.now() + 12 * 60_000)).toBe('（PID 42・12 分経過）');
  });
});

describe('ロックを取らずに動いている検査', () => {
  const p = (pid: number, command: string, ppid = 1) => ({ pid, ppid, ageMin: 1, command });
  const pids = (...ps: ReturnType<typeof p>[]) => heavyProcesses(ps, 1000).map((x) => x.pid);
  it('bun が動かしている検査だけを数える', () => {
    expect(
      pids(
        p(10, 'bun scripts/layout.ts lens --width 1000'),
        p(11, '/opt/mise/bun/1.5.0/bin/bun run scripts/style.ts save x'),
        p(12, 'bun /work/tools/scripts/shot-diff.ts'),
      ),
    ).toEqual([10, 11, 12]);
  });
  it('名前を含むだけのシェルや道具と、ロックを待っているものは数えない', () => {
    expect(
      pids(
        p(10, `/bin/zsh -c grep 'bun scripts/layout.ts' x`),
        p(11, 'python3 watch.py bun scripts/layout.ts'),
        p(12, 'bun scripts/heavy.ts style save scripts/style.ts'),
        p(13, 'bun run layout lens'),
        p(14, 'bun scripts/layout-page.ts'),
      ),
    ).toEqual([]);
  });
  it('前の版の local-checks が、ロックを待っているものを検査と取り違えない', () => {
    const old = /scripts[\\/](layout|style|behavior|audio-golden|layout-shift|loudness|shot-diff)\.ts\b/;
    expect(old.test('bun scripts/heavy.ts style save ../style')).toBe(false);
    expect(old.test('bun scripts/heavy.ts shot-diff lens')).toBe(false);
  });
  it('自分を起動したものは数えない', () => {
    expect(pids(p(10, 'bun scripts/style.ts'), p(1000, 'bun scripts/local-checks.ts', 10))).toEqual([]);
  });
});

describe('数ファイルだけのテスト', () => {
  const files = ['test/a.test.ts', 'test/b.test.ts', 'test/lib/c.test.ts', 'test/lib/d.test.ts'];
  const few = (...args: string[]) => fewTests(args, files, '/work/');
  it('当たるファイルが 3 つまでなら軽いとみなす', () => {
    expect(few('test/a.test.ts')).toBe(true);
    expect(few('/work/test/a.test.ts:12')).toBe(true);
    expect(few('--', './test/lib/', '-t', '名前')).toBe(true);
    expect(few('test/')).toBe(false);
  });
  it('絞っていない・絞ったか分からないものは重いとみなす', () => {
    expect(few()).toBe(false);
    expect(few('--shard=1/2')).toBe(false);
    expect(few('--project', 'unit')).toBe(false);
    expect(few('-t', 'test/a.test.ts')).toBe(false);
    expect(few('.')).toBe(false);
  });
});
