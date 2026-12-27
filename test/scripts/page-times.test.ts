import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addTimes, readTimes, slowestFirst, writeTimes } from '../../scripts/lib/page-times';
import { release, tryLock } from '../../scripts/lib/repo-lock';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'page-times-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('slowestFirst', () => {
  it('記録のあるページを遅い順に並べる', () => {
    expect(slowestFirst(['a', 'b', 'c'], { a: 10, b: 300, c: 20 })).toEqual(['b', 'c', 'a']);
  });

  it('記録の無いページを先に置き、元の順を保つ', () => {
    expect(slowestFirst(['a', 'new2', 'b', 'new1'], { a: 1, b: 2 })).toEqual(['new2', 'new1', 'b', 'a']);
  });

  it('同じ時間なら元の順', () => {
    expect(slowestFirst(['x', 'y', 'z'], { x: 5, y: 5, z: 5 })).toEqual(['x', 'y', 'z']);
  });

  it('記録にだけあるページは足さない', () => {
    expect(slowestFirst(['a'], { a: 1, gone: 999 })).toEqual(['a']);
  });
});

describe('readTimes・writeTimes', () => {
  it('書いたものを読み戻せる', () => {
    const p = join(dir, 'layout-times.json');
    writeTimes(p, { impact: 374633, index: 4667 });
    expect(readTimes(p)).toEqual({ impact: 374633, index: 4667 });
  });

  it('無い・壊れた・バージョンの違うファイルは空', () => {
    expect(readTimes(join(dir, 'none.json'))).toEqual({});
    const broken = join(dir, 'broken.json');
    writeFileSync(broken, '{');
    expect(readTimes(broken)).toEqual({});
    const old = join(dir, 'old.json');
    writeFileSync(old, JSON.stringify({ v: 0, ms: { a: 1 } }));
    expect(readTimes(old)).toEqual({});
    const arr = join(dir, 'array.json');
    writeFileSync(arr, JSON.stringify({ v: 1, ms: [42, 55] }));
    expect(readTimes(arr)).toEqual({});
  });

  it('数でない・負の時間は捨てる', () => {
    const p = join(dir, 'mixed.json');
    writeFileSync(p, JSON.stringify({ v: 1, ms: { a: 1, b: 'x', c: -1, d: null } }));
    expect(readTimes(p)).toEqual({ a: 1 });
  });
});

describe('addTimes', () => {
  it('読み直してから重ねるので、ほかの実行が書き足したページを消さない', () => {
    const p = join(dir, 'layout-times.json');
    writeTimes(p, { a: 1, b: 2 });
    // ほかの worktree の実行が、こちらが読んだ後に c を書き足した
    writeTimes(p, { ...readTimes(p), c: 3 });
    expect(addTimes(p, { b: 20 })).toBe(true);
    expect(readTimes(p)).toEqual({ a: 1, b: 20, c: 3 });
  });

  it('ロックが取れなければ書かずに false', () => {
    const p = join(dir, 'layout-times.json');
    writeTimes(p, { a: 1 });
    // 動いているプロセス（この試験のプロセスの親）が持っているロック
    expect(tryLock(`${p}.lock`, process.ppid)).toBeNull();
    try {
      expect(addTimes(p, { a: 99 }, 200)).toBe(false);
      expect(readTimes(p)).toEqual({ a: 1 });
    } finally {
      release(`${p}.lock`, process.ppid);
    }
  });
});
