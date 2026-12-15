import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pidOf, reclaimStale, release, tryLock } from '../../scripts/lib/repo-lock';

/** 終わったとみなす PID */
const DEAD = 900001;
const isAlive = (pid: number) => pid !== DEAD;

let root: string;
let dir: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'repo-lock-'));
  dir = join(root, 'local-checks.lock');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('repo-lock', () => {
  it('1 つだけが取れ、持ち主が外すと次が取れる', () => {
    expect(tryLock(dir, 1)).toBe(true);
    expect(pidOf(dir)).toBe(1);
    expect(tryLock(dir, 2)).toBe(false);
    release(dir, 2);
    expect(pidOf(dir)).toBe(1);
    release(dir, 1);
    expect(tryLock(dir, 2)).toBe(true);
  });

  it('持ち主の終わったロックを引き取る', () => {
    expect(tryLock(dir, DEAD)).toBe(true);
    reclaimStale(dir, DEAD, isAlive);
    expect(existsSync(dir)).toBe(false);
    expect(tryLock(dir, 1)).toBe(true);
  });

  it('同じ古い PID を読んだ 2 つの待ち手のうち、後の方は先の方が取り直したロックを消さない', () => {
    expect(tryLock(dir, DEAD)).toBe(true);
    // A と B が DEAD を読む。A が引き取って取り直した後に、B が引き取ろうとする
    reclaimStale(dir, DEAD, isAlive);
    expect(tryLock(dir, 1)).toBe(true);
    reclaimStale(dir, DEAD, isAlive);
    expect(pidOf(dir)).toBe(1);
    expect(tryLock(dir, 2)).toBe(false);
  });

  it('動いている持ち主のロックは引き取らない', () => {
    expect(tryLock(dir, 1)).toBe(true);
    reclaimStale(dir, 1, isAlive);
    expect(pidOf(dir)).toBe(1);
  });

  it('引き取りの排他が使われている間は引き取らず、古い排他の取り残しは消す', () => {
    expect(tryLock(dir, DEAD)).toBe(true);
    mkdirSync(`${dir}.reclaim`);
    reclaimStale(dir, DEAD, isAlive);
    expect(pidOf(dir)).toBe(DEAD);
    const old = new Date(Date.now() - 120_000);
    utimesSync(`${dir}.reclaim`, old, old);
    reclaimStale(dir, DEAD, isAlive);
    expect(existsSync(`${dir}.reclaim`)).toBe(false);
    reclaimStale(dir, DEAD, isAlive);
    expect(existsSync(dir)).toBe(false);
  });

  it('PID のないロックも引き取る', () => {
    mkdirSync(dir);
    writeFileSync(join(dir, 'x'), '');
    expect(tryLock(dir, 1)).toBe(false);
    reclaimStale(dir, 0, isAlive);
    expect(tryLock(dir, 1)).toBe(true);
  });
});
