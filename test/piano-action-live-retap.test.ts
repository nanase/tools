import { describe, expect, it } from 'vitest';
import { events, stages } from '../src/tools/piano-action/stages';
import { go, live, toRest } from './piano-action-live-helpers';

describe('戻る途中で押し直す', () => {
  /** 離してから after [s] 後に押し直す */
  function again(after: number) {
    const a = live();
    a.down();
    go(a, 0.3);
    a.up();
    go(a, after);
    a.down();
    go(a, 0.3);
    a.up();
    toRest(a);
    return a.toRun();
  }
  it('鍵が半分戻ったところで押し直すと、もう一度打てる', () => {
    const R = again(0.14);
    expect(events(R).strikes.length).toBe(2);
    expect(stages(R).map((s) => s.id)).toContain('rep');
  });
  it('押し直しで打てたら、押し直す時機によらず段階に連打が出る', () => {
    /* 記録は 5 刻みごとなので、刻み単位でずらして力の山の拾い方を変える */
    for (const ms of [130, 140, 150])
      for (let j = 1; j < 5; j++) {
        const R = again(ms / 1000 + j * 2e-5);
        expect(events(R).strikes).toHaveLength(2);
        expect(stages(R).map((s) => s.id)).toContain('rep');
      }
  });
  it('離してすぐ押し直すと、ジャックが戻っていないので打てない', () => {
    expect(events(again(0.005)).strikes.length).toBe(1);
  });
});
