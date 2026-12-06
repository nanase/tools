import { describe, expect, it } from 'vitest';
import type { LiveAction } from '../src/tools/piano-action/live';
import { dipAt } from '../src/tools/piano-action/sim';
import { events, stages } from '../src/tools/piano-action/stages';
import { base, go, live, toRest } from './piano-action-live-helpers';

describe('押して離す', () => {
  it('強く: 押してから約 60 ms で 1 回打ち、速さは計算済みの強い打鍵と同じくらい', () => {
    const a = live();
    a.down();
    go(a, 0.3);
    a.up();
    toRest(a);
    expect(a.done).toBe(true);
    const E = events(a.toRun());
    expect(E.strikes).toHaveLength(1);
    expect(E.strikes[0].t).toBeGreaterThan(0.04);
    expect(E.strikes[0].t).toBeLessThan(0.09);
    expect(E.strikes[0].v).toBeGreaterThan(2.5);
    expect(E.strikes[0].v).toBeLessThan(3.5);
  });
  it('強く: 段階は計算済みの打鍵と同じ並びになる', () => {
    const a = live();
    a.down();
    go(a, 0.3);
    a.up();
    toRest(a);
    expect(stages(a.toRun()).map((s) => s.id)).toEqual(['rest', 'acc', 'let', 'hit', 'chk', 'ret', 'rest2']);
  });
  it('弱く: 計算済みの弱い打鍵と同じ 1 m/s 前後で打つ', () => {
    const a = live('piano');
    a.down();
    go(a, 0.5);
    a.up();
    toRest(a);
    const E = events(a.toRun());
    expect(E.strikes).toHaveLength(1);
    expect(E.strikes[0].v).toBeGreaterThan(0.6);
    expect(E.strikes[0].v).toBeLessThan(1.5);
  });
  it('静止に戻ると姿勢は押す前とほぼ同じ', () => {
    const a = live();
    a.down();
    go(a, 0.3);
    a.up();
    toRest(a);
    for (let i = 0; i < 5; i++) expect(Math.abs(a.action.q[i] - base.q0[i])).toBeLessThan(0.01);
  });
});

describe('短いクリック', () => {
  it('すぐ離しても打弦までは押した扱いにして、1 回打って戻る', () => {
    for (const kind of ['forte', 'piano'] as const) {
      const a = live(kind);
      a.down();
      go(a, 0.02);
      a.up();
      toRest(a);
      expect(a.done).toBe(true);
      expect(events(a.toRun()).strikes).toHaveLength(1);
    }
  });
});

describe('押し続ける', () => {
  it('ハンマーはチェックで止まり、落ち着いたら計算を止める', () => {
    const a = live();
    a.down();
    go(a, 1);
    expect(a.held).toBe(true);
    const n = a.run.n;
    go(a, 5);
    expect(a.run.n).toBe(n);
    /* バックチェックがハンマーを受けている */
    expect(a.action.fn[3]).toBeGreaterThan(0.005);
    expect(a.done).toBe(false);
  });
  it('長く押してから離しても戻る', () => {
    const a = live();
    a.down();
    go(a, 5);
    a.up();
    toRest(a);
    expect(a.done).toBe(true);
  });
});

describe('離したらすぐ戻る', () => {
  const dipNow = (a: LiveAction) => dipAt(a.run, a.run.n - 1);
  it('押し続けたあと離すと、30 ms で鍵が 1 mm 以上上がる', () => {
    const a = live();
    a.down();
    go(a, 0.3);
    const d0 = dipNow(a);
    a.up();
    go(a, 0.03);
    expect(d0 - dipNow(a)).toBeGreaterThan(0.001);
  });
  it('ジャックが抜けたあとなら、短く押して離しても待たずに力を抜く', () => {
    const a = live();
    a.down();
    go(a, 0.08);
    a.up();
    expect(a.pressing).toBe(false);
    go(a, 0.001);
    expect(a.action.force).toBe(0);
  });
  it('ジャックが抜ける前に離すと、抜けるまで押した扱いにして打つ', () => {
    const a = live();
    a.down();
    go(a, 0.02);
    a.up();
    expect(a.pressing).toBe(true);
    toRest(a);
    expect(events(a.toRun()).strikes).toHaveLength(1);
  });
  it('100 ms 押して 100 ms 離すのをくり返すと、毎回打てる', () => {
    let n = 0;
    const a = live();
    a.onStrike = () => n++;
    for (let i = 0; i < 4; i++) {
      a.down();
      go(a, 0.1);
      a.up();
      go(a, 0.1);
    }
    expect(n).toBe(4);
  });
  it('静止まで戻ってから押し直すと、最初の打鍵と同じ速さで打つ', () => {
    const v: number[] = [];
    const a = live();
    a.onStrike = (s) => v.push(s.v);
    for (let i = 0; i < 3; i++) {
      a.down();
      go(a, 0.2);
      a.up();
      go(a, 0.2);
    }
    expect(v).toHaveLength(3);
    for (const x of v) expect(Math.abs(x - v[0])).toBeLessThan(0.15);
  });
});

describe('何度も押し直す', () => {
  it('記録は直近の 2 回ぶんだけ残し、段階に分けられる', () => {
    const a = live();
    for (let i = 0; i < 5; i++) {
      a.down();
      go(a, 0.3);
      a.up();
      go(a, 0.14);
    }
    toRest(a);
    const R = a.toRun();
    expect(events(R).strikes.length).toBeLessThanOrEqual(2);
    expect(stages(R).length).toBeGreaterThan(2);
  });
});

describe('打弦の知らせ', () => {
  it('弦に当たるたびに 1 回、速さとともに知らせる', () => {
    const got: number[] = [];
    const a = live();
    a.onStrike = (s) => got.push(s.v);
    a.down();
    go(a, 0.3);
    a.up();
    toRest(a);
    expect(got).toHaveLength(1);
    expect(got[0]).toBeGreaterThan(2.5);
  });
});

describe('いまの段階', () => {
  it('押している間に 加速 → レットオフ → 打弦 → チェック と変わり、離すと 戻り → 静止', () => {
    const seen: string[] = [];
    const a = live();
    a.down();
    for (let i = 0; i < 300; i++) {
      a.advance(0.001);
      if (seen[seen.length - 1] !== a.stage) seen.push(a.stage);
    }
    a.up();
    for (let i = 0; i < 2000 && !a.done; i++) {
      a.advance(0.001);
      if (seen[seen.length - 1] !== a.stage) seen.push(a.stage);
    }
    expect(seen).toEqual(['rest', 'acc', 'let', 'hit', 'chk', 'ret', 'rest2']);
  });
});
