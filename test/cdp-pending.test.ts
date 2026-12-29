import { describe, expect, it } from 'vitest';
import { CdpPending } from '../scripts/lib/cdp-pending';

describe('CDP の返事待ち', () => {
  it('切れたセッションの待ちだけを終え、生きているセッションは返事を待つ', () => {
    const waiting = new CdpPending<string>();
    const results: string[] = [];
    waiting.set(1, 'stopped', (s) => results.push(`1:${s}`));
    waiting.set(2, 'live', (s) => results.push(`2:${s}`));
    waiting.set(3, 'stopped', (s) => results.push(`3:${s}`));
    waiting.detach('stopped', '切断');
    expect(results).toEqual(['1:切断', '3:切断']);
    waiting.resolve(1, '遅れた返事');
    expect(results).toHaveLength(2);
    waiting.resolve(2, '完了');
    expect(results).toEqual(['1:切断', '3:切断', '2:完了']);
  });

  it('削除した待ちは終了せず、接続の切断では残りをすべて終了する', () => {
    const waiting = new CdpPending<string>();
    const results: string[] = [];
    waiting.set(1, undefined, (s) => results.push(s));
    waiting.set(2, 'live', (s) => results.push(s));
    waiting.delete(1);
    waiting.close('切断');
    expect(results).toEqual(['切断']);
  });
});
