import { describe, expect, it } from 'vitest';
import { WorkletQueue } from '../../src/lib/audio/worklet-queue';

/** 標本化周波数 1000 Hz のキュー（時刻 0.001 s がサンプル 1） */
function queue() {
  const fired: string[] = [],
    q = new WorkletQueue<{ at: number; name: string }>(1000, (m) => fired.push(m.name));
  /** 処理 1 回（128 サンプル、最初のサンプルの番号 frame）を区切り、区切りの先頭の位置と、そこで始めたイベントを返す */
  const block = (frame: number) => {
    const out: string[] = [];
    for (let i = 0, j = 0; i < 128; i = j) {
      j = q.next(i, 128, frame);
      out.push(`${i}:${fired.splice(0).join(',')}`);
    }
    return out;
  };
  return { q, block };
}

describe('ワークレットの予約キュー', () => {
  it('時刻の順に並べ、同じ時刻なら届いた順にする', () => {
    const { q, block } = queue();
    q.push({ at: 0.005, name: 'c' });
    q.push({ at: 0.002, name: 'a' });
    q.push({ at: 0.005, name: 'd' });
    q.push({ at: 0.002, name: 'b' });
    expect(block(0)).toEqual(['0:', '2:a,b', '5:c,d']);
  });

  it('処理を出来事の標本で区切り、過ぎた出来事は処理の頭で、先の出来事は次の処理で始める', () => {
    const { q, block } = queue();
    q.push({ at: 0.1, name: 'past' });
    q.push({ at: 0.13, name: 'x' });
    q.push({ at: 0.131, name: 'y' });
    q.push({ at: 0.3, name: 'later' });
    expect(block(100)).toEqual(['0:past', '30:x', '31:y']);
    expect(block(228)).toEqual(['0:', '72:later']);
  });

  it('clear で予約をすべて消す', () => {
    const { q, block } = queue();
    q.push({ at: 0.001, name: 'a' });
    q.clear();
    expect(block(0)).toEqual(['0:']);
  });
});
