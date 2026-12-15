/**
 * 同じリポジトリのすべての worktree で共有するロック（scripts/local-checks.ts が使う）。
 * - ロックは中に持ち主の PID を書いたフォルダ。PID を書いた一時のフォルダの名前を付け替えて取るので、
 *   ロックはいつも PID を持つ（中身のあるフォルダへは付け替えられない）
 * - 持ち主のプロセスが終わったロックは引き取る。引き取りは短い排他（<ロック>.reclaim）の中で行い、
 *   その中で PID を読み直す。ほかの待ち手が先に引き取って取り直したロックを消さないため
 * - 外すのは自分のロックだけ
 */
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';

/** 引き取りの排他が、これより古ければ取り残しとみなす [ms] */
const RECLAIM_STALE_MS = 60_000;

/** ロックの持ち主の PID。読めなければ 0 */
export function pidOf(dir: string): number {
  try {
    return Number(readFileSync(`${dir}/pid`, 'utf8')) || 0;
  } catch {
    return 0;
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

const taken = (e: unknown): boolean =>
  ['EEXIST', 'ENOTEMPTY', 'EPERM', 'EISDIR'].includes((e as NodeJS.ErrnoException).code ?? '');

/** ロックを取る。取れたら true、ほかの持ち主がいれば false */
export function tryLock(dir: string, pid: number): boolean {
  const mine = `${dir}.${pid}`;
  mkdirSync(mine, { recursive: true });
  writeFileSync(`${mine}/pid`, String(pid));
  try {
    renameSync(mine, dir);
    return true;
  } catch (e) {
    rmSync(mine, { recursive: true, force: true });
    if (taken(e)) return false;
    throw e;
  }
}

/**
 * 持ち主の終わったロックを消す。dead は待ち手が前に読んだ PID。
 * 排他の中で読み直し、まだ同じ PID で、そのプロセスが終わっているときだけ消す
 */
export function reclaimStale(dir: string, dead: number, isAlive: (pid: number) => boolean = alive): void {
  const mutex = `${dir}.reclaim`;
  try {
    mkdirSync(mutex);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    // 引き取りの途中で止まったプロセスの取り残し。次の回に取り直す
    try {
      if (Date.now() - statSync(mutex).mtimeMs > RECLAIM_STALE_MS) rmSync(mutex, { recursive: true, force: true });
    } catch {}
    return;
  }
  try {
    const now = pidOf(dir);
    if (now === dead && (dead === 0 || !isAlive(dead))) rmSync(dir, { recursive: true, force: true });
  } finally {
    rmSync(mutex, { recursive: true, force: true });
  }
}

/** 自分のロックなら外す */
export function release(dir: string, pid: number): void {
  if (pidOf(dir) === pid) rmSync(dir, { recursive: true, force: true });
}
