import { describe, expect, it } from 'vitest';
import { SourceCache } from '../../src/lib/audio/listen-job';
import { TEST_FS } from '../../src/lib/audio/test-source';

describe('Worker 側の音源のキャッシュ', () => {
  it('試し音源を作り、入力レベルを掛けた列を同じ条件では使い回す', () => {
    const c = new SourceCache();
    c.take({ kind: 'gen', name: 'sine', f: 440 });
    expect(c.F).toBe(TEST_FS);
    const a = c.input(0),
      b = c.input(0);
    expect(b).toBe(a);
    expect(a).toHaveLength(1);
    const half = c.input(-6.0206)[0];
    expect(half).not.toBe(a[0]);
    for (const i of [100, 1000, 5000]) expect(half[i]).toBeCloseTo(a[0][i] * 0.5, 4);
  });
  it('音源を受け取るたびに ver が進み、キャッシュを作り直す', () => {
    const c = new SourceCache();
    const x = [Float32Array.from([1, -1, 0.5])];
    c.take({ kind: 'src', x, F: 8000 });
    const v0 = c.ver,
      a = c.input(0);
    expect(c.F).toBe(8000);
    expect(Array.from(a[0])).toEqual([1, -1, 0.5]);
    c.take({ kind: 'src', x, F: 8000 });
    expect(c.ver).toBe(v0 + 1);
    expect(c.input(0)).not.toBe(a);
  });
});
