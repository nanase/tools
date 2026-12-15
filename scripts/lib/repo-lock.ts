/**
 * 同じリポジトリのすべての worktree で共有するロック（scripts/local-checks.ts が使う）。
 * - ロックは中に持ち主の PID を書いたフォルダ
 * - 取る・引き取る・外すは、どれも短い排他（<ロック>.mutex を mkdir）の中で行う。
 *   排他の中で持ち主を読み直すので、ほかの待ち手が取り直したロックを消さない
 * - 持ち主のプロセスが終わったロックと、PID のないロック（排他の中で作る途中で止まったもの）は引き取る
 * - 排他は数ミリ秒で外れる。長く外れないときは、古さで奪わずに止めて、消すよう人に頼む
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { sleepSync } from './sleep';

/** 排他が外れるのを待つ上限 [ms] */
const MUTEX_WAIT_MS = 10_000;

/** ロックの持ち主の PID。ロックが無ければ null、PID が無ければ 0。ほかの読めない理由は例外 */
export function holder(dir: string): number | null {
  try {
    return Number(readFileSync(`${dir}/pid`, 'utf8')) || 0;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    return existsSync(dir) ? 0 : null;
  }
}

/** プロセスが動いているか */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** 排他の中で fn を行う。排他が長く外れなければ例外 */
function withMutex<T>(dir: string, fn: () => T): T {
  const mutex = `${dir}.mutex`;
  const until = Date.now() + MUTEX_WAIT_MS;
  for (;;) {
    try {
      mkdirSync(mutex);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      if (Date.now() > until)
        throw new Error(`${mutex} が外れません。ほかの local-checks が動いていないことを確かめてから消してください`);
      sleepSync(50);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(mutex, { recursive: true, force: true });
  }
}

/**
 * ロックを取る。取れたら null、動いている持ち主がいればその PID を返す。
 * 持ち主の終わったロックと PID のないロックは、引き取ってから取る
 */
export function tryLock(dir: string, pid: number, isAlive: (pid: number) => boolean = alive): number | null {
  return withMutex(dir, () => {
    const now = holder(dir);
    if (now !== null && now !== 0 && isAlive(now)) return now;
    if (now !== null) rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir);
    writeFileSync(`${dir}/pid`, String(pid));
    return null;
  });
}

/** 自分のロックなら外す */
export function release(dir: string, pid: number): void {
  withMutex(dir, () => {
    if (holder(dir) === pid) rmSync(dir, { recursive: true, force: true });
  });
}
