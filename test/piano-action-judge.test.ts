/** 整調の値の色の判定（judge.ts）と、標準の整調の表（judge-table.ts） */
import { describe, expect, it } from 'vitest';
import { judge, levelOf, type Verdict, verdictText } from '../src/tools/piano-action/judge';
import { TABLE } from '../src/tools/piano-action/judge-table';
import { REG0 } from '../src/tools/piano-action/model';
import { REGS, type RegKey, toReg } from '../src/tools/piano-action/params';
import { REP, repeatAfter, simulate } from '../src/tools/piano-action/sim';
import { stages } from '../src/tools/piano-action/stages';

const OK: Verdict = ['', '', ''];

describe('整調の判定', () => {
  it('失敗する打鍵の数で 3 段階に分ける', () => {
    expect(levelOf(OK)).toBe(0);
    expect(levelOf(['', '', 'fail'])).toBe(1);
    expect(levelOf(['miss', '', 'miss'])).toBe(1);
    expect(levelOf(['block', 'block', 'block'])).toBe(2);
  });

  it('起きることを、打鍵の名前と一緒に文にする', () => {
    expect(verdictText(OK)).toBe('どの打鍵でも正常に動く');
    expect(verdictText(['block', 'block', 'block'])).toBe('どの打鍵でもブロッキング');
    expect(verdictText(['miss', '', 'miss'])).toBe('「強く」と「強く・連打」で空振り');
    expect(verdictText(['', 'hit2', 'fail'])).toBe('「弱く」で 2 度打ち、連打できない');
    expect(verdictText(['', '', 'shaky'])).toBe('連打できないことがある');
  });
});

describe('標準の整調の表', () => {
  it('並びの値が全部あり、標準の値は正常', () => {
    for (const d of REGS) {
      const k = d.k as RegKey;
      expect(
        TABLE[k].map(([x]) => x),
        k,
      ).toEqual(d.list);
      expect(TABLE[k].find(([x]) => x === d.v)?.[1], k).toEqual(OK);
    }
  });

  /*
   * 表の全部を計算すると 1 分近くかかるので、困りごとごとに 1 つずつ選ぶ。合わなければ bun run data:piano-action-table で作り直す。
   * 打弦距離 40〜42 mm・バックチェック 30 mm・ばね 20〜50 % は、連打できるかが Math 関数の末尾の桁で変わるので選ばない
   */
  const v0 = Object.fromEntries(REGS.map((d) => [d.k, d.v])) as Record<RegKey, number>;
  it.each([
    ['letoff', 0, ['block', 'block', 'block']],
    ['letoff', 5, OK],
    ['blow', 56, ['miss', '', 'miss']],
    ['dip', 8, ['', 'hit2', 'fail']],
    ['spring', 5, ['', '', 'fail']],
  ] as [RegKey, number, Verdict][])('%s が %s のときの計算と合う', (k, x, want) => {
    expect(TABLE[k].find(([v]) => v === x)?.[1]).toEqual(want);
    expect(judge(toReg({ ...v0, [k]: x }))).toEqual(want);
  });
});

describe('押し直す間を変えた連打', () => {
  it('同じ間なら、初めから計算したのと同じ記録になる', () => {
    const R = simulate('rep', REG0),
      same = repeatAfter(R, REP.gap),
      late = repeatAfter(R, REP.gap + 0.001);
    expect(same.q).toEqual(R.q);
    expect(same.fn).toEqual(R.fn);
    expect(same.force).toEqual(R.force);
    expect(late.q).not.toEqual(R.q);
  });
});

describe('空振り', () => {
  it('打弦距離が長く、上がる途中でハンマーの尾がバックチェックに引っかかると、空振りの段階になる', () => {
    const L = stages(simulate('forte', { ...REG0, blow: 0.056 }));
    expect(L.slice(0, 4).map((s) => s.id)).toEqual(['rest', 'acc', 'jam', 'ret']);
    expect(L[2].name).toBe('空振り');
    /* 押し始めてまもなく引っかかり、離すまで続く */
    expect(L[2].t0 - L[1].t0).toBeLessThan(0.05);
    expect(L[2].t1 - L[2].t0).toBeGreaterThan(0.2);
  });
});
