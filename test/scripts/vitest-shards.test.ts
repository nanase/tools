import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { BaseSequencer, type TestSpecification, type Vitest } from 'vitest/node';
import { WeightedSequencer } from '../../scripts/vitest-sequencer';
import { splitShards, WEIGHTS } from '../../scripts/vitest-shards';

const files = readdirSync('test', { recursive: true, encoding: 'utf8' })
  .filter((p) => p.endsWith('.test.ts'))
  .map((p) => p.replaceAll('\\', '/'))
  .map((p) => ({ path: `test/${p}`, project: p.startsWith('pages/') ? 'pages' : 'unit' }));
const key = (f: { path: string; project: string }) => `${f.project}:${f.path}`;

describe('テストの分割', () => {
  it('全ファイルがいずれかの組に 1 度入り、入力順に依存しない', () => {
    const split = splitShards(files, 2);
    const a = split[0].map(key),
      b = split[1].map(key);
    expect(new Set(a).size).toBe(a.length);
    expect(new Set(b).size).toBe(b.length);
    expect(a.filter((x) => b.includes(x))).toEqual([]);
    expect([...a, ...b].sort()).toEqual(files.map(key).sort());
    expect(splitShards([...files].reverse(), 2).map((s) => s.map(key))).toEqual(split.map((s) => s.map(key)));
  });
  it('重さの表のファイルが存在する', () => {
    expect(Object.keys(WEIGHTS).filter((p) => !existsSync(p))).toEqual([]);
  });
});

describe('テストの順番', () => {
  it('全ファイルに記録があれば Vitest の順番を使う', async () => {
    const spec = {} as TestSpecification;
    const ctx = { cache: { getTestSpecificationResult: () => ({ duration: 1 }) } } as unknown as Vitest;
    const base = vi.spyOn(BaseSequencer.prototype, 'sort').mockResolvedValue([spec]);
    try {
      expect(await new WeightedSequencer(ctx).sort([spec])).toEqual([spec]);
      expect(base).toHaveBeenCalledOnce();
    } finally {
      base.mockRestore();
    }
  });
  it('記録がなければ重いファイルを先にする', async () => {
    const make = (name: string) =>
      ({
        moduleId: `${process.cwd()}/${name}`,
        project: { name: 'unit', config: { sequence: { groupOrder: 0 } } },
      }) as unknown as TestSpecification;
    const light = make('test/unknown.test.ts'),
      heavy = make('test/fm-radio.test.ts');
    const ctx = {
      config: { root: process.cwd() },
      cache: { getTestSpecificationResult: () => undefined },
    } as unknown as Vitest;
    expect(await new WeightedSequencer(ctx).sort([light, heavy])).toEqual([heavy, light]);
  });
});
