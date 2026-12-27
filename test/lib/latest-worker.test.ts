import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { latestWorker } from '../../src/lib/ui/latest-worker';

/** postMessage を記録するだけの Worker。応答とエラーは手で起こす */
class FakeWorker {
  sent: { message: unknown; transfer?: Transferable[] }[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  terminate(): void {
    this.terminated = true;
  }
  postMessage(message: unknown, transfer?: Transferable[]): void {
    this.sent.push({ message, transfer });
  }
  reply(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }
  /** エラーを起こし、preventDefault が呼ばれたかを返す */
  fail(): { prevented: boolean } {
    const ev = { prevented: false };
    this.onerror?.({
      preventDefault() {
        ev.prevented = true;
      },
    } as ErrorEvent);
    return ev;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** latestWorker と、作った Worker・受けた応答・呼ばれた順の記録の組 */
function setup(spawn?: () => Worker, onSpawn?: () => void) {
  const workers: FakeWorker[] = [];
  const replies: unknown[] = [];
  const log: string[] = [];
  const lw = latestWorker<number>({
    spawn:
      spawn ??
      (() => {
        const w = new FakeWorker();
        workers.push(w);
        return w as unknown as Worker;
      }),
    onReply: (r) => replies.push(r),
    onSpawn:
      onSpawn ??
      (() => {
        log.push('spawn');
      }),
    onFail: () => log.push('fail'),
    onError: () => log.push('error'),
  });
  return { lw, workers, replies, log };
}

describe('latestWorker', () => {
  it('最初の依頼で Worker を作り、onSpawn を依頼より先に呼ぶ', () => {
    const { lw, workers, log } = setup();
    expect(lw.alive).toBe(false);
    lw.request(
      () => {
        log.push('begin');
        return { id: 1 };
      },
      () => log.push('local'),
    );
    expect(log).toEqual(['begin', 'spawn']);
    expect(lw.alive).toBe(true);
    expect(workers).toHaveLength(1);
    expect(workers[0].sent).toEqual([{ message: { id: 1 }, transfer: undefined }]);
  });

  it('2 回目からは同じ Worker を使い、onSpawn を呼ばない', () => {
    const { lw, workers, log } = setup();
    lw.request(() => 1, vi.fn());
    lw.settle();
    lw.request(() => 2, vi.fn());
    expect(workers).toHaveLength(1);
    expect(log).toEqual(['spawn']);
    expect(workers[0].sent.map((s) => s.message)).toEqual([1, 2]);
  });

  it('計算中の依頼は begin も呼ばず、settle が一度だけ true を返す', () => {
    const { lw, workers } = setup();
    const begin = vi.fn(() => 1);
    lw.request(begin, vi.fn());
    lw.request(begin, vi.fn());
    lw.request(begin, vi.fn());
    expect(begin).toHaveBeenCalledTimes(1);
    expect(workers[0].sent).toHaveLength(1);
    expect(lw.settle()).toBe(true);
    expect(lw.settle()).toBe(false);
  });

  it('待たせた依頼が無ければ settle は false を返し、次の依頼を通す', () => {
    const { lw, workers } = setup();
    lw.request(() => 1, vi.fn());
    expect(lw.settle()).toBe(false);
    lw.request(() => 2, vi.fn());
    expect(workers[0].sent).toHaveLength(2);
  });

  it('release は計算中だけを解き、待たせた印を残す', () => {
    const { lw, workers } = setup();
    lw.request(() => 1, vi.fn());
    lw.request(() => 2, vi.fn());
    lw.release();
    lw.request(() => 3, vi.fn());
    expect(workers[0].sent.map((s) => s.message)).toEqual([1, 3]);
    expect(lw.settle()).toBe(true);
  });

  it('応答を onReply へ渡す', () => {
    const { lw, workers, replies } = setup();
    lw.request(() => 1, vi.fn());
    workers[0].reply('a');
    expect(replies).toEqual(['a']);
  });

  it('send は Worker があれば転送物つきで送り、無ければ何もしない', () => {
    const { lw, workers } = setup();
    lw.send('x');
    const buf = new ArrayBuffer(4);
    lw.request(() => 1, vi.fn());
    lw.send('y', [buf]);
    expect(workers[0].sent[1]).toEqual({ message: 'y', transfer: [buf] });
    expect(workers[0].sent).toHaveLength(2);
  });

  it('Worker を作れないとき、16 ms 後にメインスレッドで計算し、作り直さない', () => {
    const spawn = vi.fn(() => {
      throw new Error('no worker');
    });
    const { lw, log } = setup(spawn);
    const local = vi.fn();
    lw.request(() => 'job', local);
    expect(lw.alive).toBe(false);
    expect(local).not.toHaveBeenCalled();
    vi.advanceTimersByTime(15);
    expect(local).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(local).toHaveBeenCalledWith('job');
    lw.settle();
    lw.request(() => 'job2', local);
    vi.advanceTimersByTime(16);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(local).toHaveBeenLastCalledWith('job2');
    expect(log).toEqual([]);
  });

  it('Worker のエラーで、計算中を解き、以後はメインスレッドで計算して onFail を呼ぶ', () => {
    const { lw, workers, log } = setup();
    lw.request(() => 1, vi.fn());
    lw.request(() => 2, vi.fn());
    const ev = workers[0].fail();
    expect(ev.prevented).toBe(true);
    expect(lw.alive).toBe(false);
    expect(log).toEqual(['spawn', 'fail']);
    /* 待機中のフラグは、onFail の頼み直しが引き受けるので残さない */
    const local = vi.fn();
    lw.request(() => 3, local);
    vi.advanceTimersByTime(16);
    expect(local).toHaveBeenCalledWith(3);
    expect(workers).toHaveLength(1);
    expect(lw.settle()).toBe(false);
  });

  it('Worker のエラーの後、頼み直しが release で戻っても、待たせた印は次の計算へ持ち越さない', () => {
    const { lw, workers } = setup();
    lw.request(() => 1, vi.fn());
    lw.request(() => 2, vi.fn());
    workers[0].fail();
    lw.request(() => 3, vi.fn());
    vi.advanceTimersByTime(16);
    lw.release();
    lw.request(() => 4, vi.fn());
    vi.advanceTimersByTime(16);
    expect(lw.settle()).toBe(false);
  });

  it('Worker のエラーの後、落ちた Worker の遅れた応答は受け取らない', () => {
    const { lw, workers, replies } = setup();
    lw.request(() => 1, vi.fn());
    const dead = workers[0];
    dead.fail();
    expect(dead.terminated).toBe(true);
    lw.request(() => 2, vi.fn());
    dead.reply('late');
    expect(replies).toEqual([]);
    expect(lw.alive).toBe(false);
  });

  it('Worker のエラーの後、落ちた Worker の遅れたエラーで onFail を重ねて呼ばない', () => {
    const { lw, workers, log } = setup();
    lw.request(() => 1, vi.fn());
    workers[0].fail();
    workers[0].fail();
    expect(log).toEqual(['spawn', 'fail']);
  });

  it('begin が例外を投げたら、例外を伝え、計算中と待たせた印を外し、onError を呼んで次の依頼を通す', () => {
    const { lw, workers, log } = setup();
    expect(() =>
      lw.request(() => {
        throw new Error('begin');
      }, vi.fn()),
    ).toThrow('begin');
    expect(log).toEqual(['error']);
    expect(workers).toHaveLength(0);
    lw.request(() => 1, vi.fn());
    expect(workers[0].sent.map((s) => s.message)).toEqual([1]);
  });

  it('Worker へ送るときに例外が起きても、計算中を解く', () => {
    const { lw, workers, log } = setup();
    lw.request(() => 1, vi.fn());
    lw.settle();
    workers[0].postMessage = () => {
      throw new Error('clone');
    };
    expect(() => lw.request(() => 2, vi.fn())).toThrow('clone');
    expect(log).toEqual(['spawn', 'error']);
    workers[0].postMessage = FakeWorker.prototype.postMessage;
    lw.request(() => 3, vi.fn());
    expect(workers[0].sent.map((s) => s.message)).toEqual([1, 3]);
  });

  it('local が例外を投げたら、計算中を解く。例外は伝える', () => {
    const spawn = vi.fn(() => {
      throw new Error('no worker');
    });
    const { lw, log } = setup(spawn);
    lw.request(
      () => 1,
      () => {
        throw new Error('local');
      },
    );
    lw.request(() => 9, vi.fn());
    expect(() => vi.advanceTimersByTime(16)).toThrow('local');
    expect(log).toEqual(['error']);
    const local = vi.fn();
    lw.request(() => 2, local);
    vi.advanceTimersByTime(16);
    expect(local).toHaveBeenCalledWith(2);
    /* 待たせていた依頼（9）は捨てる */
    expect(lw.settle()).toBe(false);
  });

  it('onSpawn が例外を投げたら、その Worker は捨て、次の依頼で作り直して onSpawn をやり直す', () => {
    let n = 0;
    const { lw, workers, log } = setup(undefined, () => {
      if (n++ === 0) throw new Error('spawn');
    });
    expect(() => lw.request(() => 1, vi.fn())).toThrow('spawn');
    expect(workers[0].terminated).toBe(true);
    expect(lw.alive).toBe(false);
    expect(log).toEqual(['error']);
    lw.request(() => 2, vi.fn());
    expect(workers).toHaveLength(2);
    expect(workers[1].sent.map((s) => s.message)).toEqual([2]);
    expect(n).toBe(2);
  });

  it('local が計算を終えて頼み直した後で例外を投げても、その新しい計算は解かない', () => {
    const spawn = vi.fn(() => {
      throw new Error('no worker');
    });
    const { lw } = setup(spawn);
    const second = vi.fn();
    lw.request(
      () => 1,
      () => {
        lw.settle();
        lw.request(() => 2, second);
        throw new Error('late');
      },
    );
    expect(() => vi.advanceTimersByTime(16)).toThrow('late');
    const third = vi.fn();
    lw.request(() => 3, third);
    expect(third).not.toHaveBeenCalled();
    vi.advanceTimersByTime(16);
    expect(second).toHaveBeenCalledWith(2);
    expect(third).not.toHaveBeenCalled();
    expect(lw.settle()).toBe(true);
  });
});
