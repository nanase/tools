import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { holder, release, tryLock } from '../../scripts/lib/repo-lock';
import { tryLockInOrder } from '../../scripts/lib/repo-queue';

let root: string;
let dir: string;
let clock: number;
const gone = new Set<number>();
/** 時計を 1 ms ずつ進めながら、来た順に取る */
const take = (pid: number) =>
  tryLockInOrder(
    dir,
    pid,
    (p) => !gone.has(p),
    () => ++clock,
  );
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'repo-queue-'));
  dir = join(root, 'local-checks.lock');
  clock = 1000;
  gone.clear();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('repo-queue', () => {
  it('来た順に取れ、空いた後に先に見に来ても番を抜かない', () => {
    expect(take(1)).toBeNull();
    expect(take(3)).toEqual({ holder: 1, ahead: 0 });
    expect(take(2)).toEqual({ holder: 1, ahead: 1 });
    release(dir, 1);
    expect(take(2)).toEqual({ holder: null, ahead: 1 });
    expect(take(3)).toBeNull();
    expect(take(2)).toEqual({ holder: 3, ahead: 0 });
    release(dir, 3);
    expect(take(2)).toBeNull();
    expect(readdirSync(`${dir}.queue`)).toEqual([]);
  });

  it('待っている間に終わったプロセスは、順番から外す', () => {
    expect(take(1)).toBeNull();
    expect(take(2)).toEqual({ holder: 1, ahead: 0 });
    expect(take(3)).toEqual({ holder: 1, ahead: 1 });
    gone.add(1);
    gone.add(2);
    expect(take(3)).toBeNull();
    expect(holder(dir)).toBe(3);
  });

  it('止まっている待ち手は飛ばし、動き出したら元の順番に戻す', () => {
    expect(take(1)).toBeNull();
    expect(take(2)).toEqual({ holder: 1, ahead: 0 });
    expect(take(3)).toEqual({ holder: 1, ahead: 1 });
    clock += 60_000;
    expect(take(3)).toEqual({ holder: 1, ahead: 0 });
    expect(take(2)).toEqual({ holder: 1, ahead: 0 });
    release(dir, 1);
    expect(take(3)).toEqual({ holder: null, ahead: 1 });
    expect(take(2)).toBeNull();
  });

  it('札を置かない相手がロックを持っていれば待ち、同時には取らない', () => {
    expect(tryLock(dir, 9, () => true)).toBeNull();
    expect(take(1)).toEqual({ holder: 9, ahead: 0 });
    release(dir, 9);
    expect(take(1)).toBeNull();
  });
});
