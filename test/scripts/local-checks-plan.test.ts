import { describe, expect, it } from 'vitest';
import {
  type Chunk,
  type Job,
  MARGIN,
  makespan,
  minutesFor,
  planChunks,
  type RunOpts,
  runChunks,
  UNKNOWN_MS,
} from '../../scripts/local-checks-plan';

const MIN = 60_000;
const job = (pages: string[], widths = ['1000']): Job => ({ pages, widths, states: null });
const names = (cs: readonly Chunk[]) => cs.map((c) => c.pages);

describe('組の時間', () => {
  it('空いた枠から順に入れたときの、すべて終わるまでの時間', () => {
    expect(makespan([], 4)).toBe(0);
    expect(makespan([10, 3, 3, 3], 2)).toBe(10);
    expect(makespan([4, 4, 4], 2)).toBe(8);
  });
});

describe('組に分ける', () => {
  it('どのページもちょうど 1 つの組に入り、目安より遅いページのほかは目安に収まる', () => {
    const pages = Array.from({ length: 60 }, (_, i) => `p${i}`);
    const times = Object.fromEntries(pages.map((p, i) => [p, (60 - i) * MIN]));
    const cs = planChunks([job(pages)], times, 4, 30 * MIN);
    expect(names(cs).flat().sort()).toEqual([...pages].sort());
    for (const c of cs) expect(c.ms).toBeLessThanOrEqual(Math.max(30 * MIN, times[c.pages[0]]));
    expect(cs.map((c) => c.ms)).toEqual(cs.map((c) => c.ms).sort((a, b) => b - a));
  });

  it('遅い 1 ページの組は、そのページの時間を延ばさずに残りの枠を埋める', () => {
    const times = { slow: 90 * MIN, a: 50 * MIN, b: 40 * MIN, c: 30 * MIN };
    const [first, ...rest] = planChunks([job(['a', 'b', 'c', 'slow'])], times, 2, 20 * MIN);
    expect(first).toMatchObject({ pages: ['slow', 'a', 'b'], ms: 90 * MIN });
    expect(names(rest)).toEqual([['c']]);
  });

  it('幅の数を掛け、所要時間の記録のないページは長めに見積もる', () => {
    expect(planChunks([job(['a'], ['412t', '1000', '1280'])], { a: MIN }, 4)[0].ms).toBe(3 * MIN);
    expect(planChunks([job(['new'])], {}, 4)[0].ms).toBe(UNKNOWN_MS);
  });

  it('記録のないページは先に開かれるので、遅いページが後に回る分も見積もりに入れる', () => {
    const news = ['n1', 'n2', 'n3', 'n4'];
    const times = { slow: 30 * MIN };
    const cs = planChunks([job(['slow', ...news])], times, 2, 10 * MIN);
    // slow と同じ組に入る記録のないページは、枠の数より少ない 1 つだけ
    expect(cs[0].pages).toEqual(['slow', 'n1']);
    expect(cs[0].ms).toBe(30 * MIN);
    expect(names(cs).flat().sort()).toEqual([...news, 'slow'].sort());
  });

  it('幅か状態の違う検査は同じ組にせず、幅と状態をそのまま渡す', () => {
    const menu: Job = { pages: ['b'], widths: ['412t'], states: ['メニュー'] };
    const cs = planChunks([job(['a']), menu], { a: 2 * MIN, b: MIN }, 4);
    expect(cs).toEqual([
      { ...job(['a']), ms: 2 * MIN },
      { ...menu, ms: MIN },
    ]);
  });

  it('待ち時間なしで収まる制限時間なら、いちばん短い組は必ず流れる', async () => {
    const [c] = planChunks([job(['a'])], { a: 20 * MIN }, 4);
    expect(minutesFor(c)).toBe(25);
    const o = { elapsed: () => MIN, limit: 25 * MIN, run: () => {}, check: () => {}, save: () => {} };
    expect(await runChunks([c], o)).toEqual([]);
  });

  it('流すページがなければ組もない', () => {
    expect(planChunks([], {}, 4)).toEqual([]);
  });
});

describe('組を順に流す', () => {
  const chunk = (p: string, ms: number): Chunk => ({ ...job([p]), ms });
  /** 見積もりどおりに時間が進む実行。log に起きた順を残す */
  function fake(limit: number | null, over: Partial<RunOpts> = {}) {
    let now = 0;
    const log: string[] = [];
    const opts: RunOpts = {
      elapsed: () => now,
      limit,
      run: (c) => {
        now += c.ms;
        log.push(`流す ${c.pages}`);
      },
      check: () => log.push('確かめる'),
      save: (c) => log.push(`記録 ${c.pages}`),
      ...over,
    };
    return { log, opts };
  }

  it('組が終わるたびに、確かめてから記録する', async () => {
    const { log, opts } = fake(null);
    expect(await runChunks([chunk('a', MIN), chunk('b', MIN)], opts)).toEqual([]);
    expect(log).toEqual(['流す a', '確かめる', '記録 a', '流す b', '確かめる', '記録 b']);
  });

  it('次に流す組があるときだけ、組の間で順番を譲る', async () => {
    const { log, opts } = fake(null, { check: () => undefined });
    opts.yieldTurn = () => log.push('譲る');
    await runChunks([chunk('a', MIN), chunk('b', MIN)], opts);
    expect(log).toEqual(['流す a', '記録 a', '譲る', '流す b', '記録 b']);
  });

  it('譲っている間に収まらなくなった組は残し、収まる組は続けて流す', async () => {
    let now = 0;
    const { log, opts } = fake(20 * MIN, { check: () => undefined, elapsed: () => now });
    opts.run = (c) => {
      now += c.ms;
      log.push(`流す ${c.pages}`);
    };
    opts.yieldTurn = () => {
      now += 5 * MIN;
      log.push('譲る');
    };
    const left = await runChunks([chunk('a', 6 * MIN), chunk('b', 9 * MIN), chunk('c', 2 * MIN)], opts);
    expect(names(left)).toEqual([['b']]);
    expect(log).toEqual(['流す a', '記録 a', '譲る', '流す c', '記録 c']);
  });

  it('崩れの出た組と、その後の組は記録しない。前に終わった組の記録は残る', async () => {
    const saved: string[] = [];
    const { opts } = fake(null, {
      run: (c) => {
        if (c.pages[0] === 'b') throw new Error('崩れ');
      },
      save: (c) => saved.push(...c.pages),
    });
    await expect(runChunks([chunk('a', MIN), chunk('b', MIN), chunk('c', MIN)], opts)).rejects.toThrow('崩れ');
    expect(saved).toEqual(['a']);
  });

  it('流している間に作業ツリーかコミットが変わった組は記録しない', async () => {
    const saved: string[] = [];
    const { opts } = fake(null, {
      check: () => {
        throw new Error('変わった');
      },
      save: (c) => saved.push(...c.pages),
    });
    await expect(runChunks([chunk('a', MIN)], opts)).rejects.toThrow('変わった');
    expect(saved).toEqual([]);
  });

  it('制限時間に収まらない見込みの組は飛ばして、短い組を流し、残りを返す', async () => {
    const { log, opts } = fake(100 * MIN);
    const cs = [chunk('long', 80 * MIN), chunk('mid', 20 * MIN), chunk('short', 10 * MIN)];
    // 80 分の後は、余裕を見ると 20 分の組は入らず、10 分の組は入る
    expect(names(await runChunks(cs, opts))).toEqual([['mid']]);
    expect(log.filter((l) => l.startsWith('記録'))).toEqual(['記録 long', '記録 short']);
  });

  it('余裕を見ても収まるちょうどの時間なら流す', async () => {
    const { opts } = fake(10 * MIN * MARGIN);
    expect(await runChunks([chunk('a', 10 * MIN)], opts)).toEqual([]);
  });
});
