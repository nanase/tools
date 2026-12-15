import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { holder, release, tryLock } from '../../scripts/lib/repo-lock';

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
    expect(tryLock(dir, 1, isAlive)).toBeNull();
    expect(holder(dir)).toBe(1);
    expect(tryLock(dir, 2, isAlive)).toBe(1);
    release(dir, 2);
    expect(holder(dir)).toBe(1);
    release(dir, 1);
    expect(holder(dir)).toBeNull();
    expect(tryLock(dir, 2, isAlive)).toBeNull();
  });

  it('持ち主の終わったロックを引き取る', () => {
    expect(tryLock(dir, DEAD, isAlive)).toBeNull();
    expect(tryLock(dir, 1, isAlive)).toBeNull();
    expect(holder(dir)).toBe(1);
  });

  it('同じ古い PID を見た 2 つの待ち手のうち、後の方は先の方が取り直したロックを消さない', () => {
    expect(tryLock(dir, DEAD, isAlive)).toBeNull();
    expect(tryLock(dir, 1, isAlive)).toBeNull();
    expect(tryLock(dir, 2, isAlive)).toBe(1);
    expect(holder(dir)).toBe(1);
  });

  it('持ち主が外した直後に PID を読めなかった待ち手も、ほかの持ち主のロックを消さない', () => {
    expect(holder(dir)).toBeNull();
    expect(tryLock(dir, 1, isAlive)).toBeNull();
    expect(tryLock(dir, 2, isAlive)).toBe(1);
  });

  it('PID のないロックは引き取る', () => {
    mkdirSync(dir);
    expect(holder(dir)).toBe(0);
    expect(tryLock(dir, 1, isAlive)).toBeNull();
    expect(holder(dir)).toBe(1);
  });

  it('排他が外れないときは奪わずに止まる', () => {
    mkdirSync(`${dir}.mutex`);
    expect(() => tryLock(dir, 1, isAlive)).toThrow(/外れません/);
    expect(existsSync(dir)).toBe(false);
  }, 20_000);
});
