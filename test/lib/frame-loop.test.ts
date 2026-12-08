import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setPerfSource } from '../../src/lib/num/clock';
import { type FrameLoopOptions, frameLoop } from '../../src/lib/ui/frame-loop';

/** requestAnimationFrame を手で回す。取り消した番号のフレームは呼ばない */
let frames: Map<number, FrameRequestCallback>;
let ids = 0;
let clock = 0;
const runFrame = (now: number): void => {
  const fs = [...frames.values()];
  frames = new Map();
  for (const f of fs) f(now);
};

beforeEach(() => {
  frames = new Map();
  clock = 1000;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    frames.set(++ids, f);
    return ids;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  setPerfSource(() => clock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  setPerfSource(null);
});

/** dt と時刻を記録するループ。go が false を返すフレームで止まる */
function recorder(o: FrameLoopOptions, go: () => boolean = () => true) {
  const dts: number[] = [];
  const nows: number[] = [];
  const loop = frameLoop((dt, now) => {
    dts.push(dt);
    nows.push(now);
    return go();
  }, o);
  return { loop, dts, nows };
}

describe('frameLoop の dt', () => {
  it('前のフレームからの秒数を渡し、maxDt で頭を打つ', () => {
    const { loop, dts, nows } = recorder({ maxDt: 0.1 });
    loop.start();
    runFrame(2000);
    runFrame(2016);
    runFrame(2516);
    expect(dts).toEqual([0, 0.016, 0.1]);
    expect(nows).toEqual([2000, 2016, 2516]);
  });

  it('unit が ms なら、ミリ秒のまま渡して頭を打つ', () => {
    const { loop, dts } = recorder({ maxDt: 50, unit: 'ms' });
    loop.start();
    runFrame(2000);
    runFrame(2016.5);
    runFrame(2516);
    expect(dts).toEqual([0, 16.5, 50]);
  });

  it("from が 'created' なら、frameLoop() を呼んだ時刻から測る", () => {
    const { loop, dts } = recorder({ maxDt: 0.1, from: 'created' });
    clock = 1010;
    loop.start();
    runFrame(1016);
    expect(dts).toEqual([0.016]);
  });

  it("from が 'origin' なら、時刻 0 から測る", () => {
    const { loop, dts } = recorder({ maxDt: 0.1, from: 'origin' });
    loop.start();
    runFrame(40);
    runFrame(2000);
    expect(dts).toEqual([0.04, 0.1]);
  });

  it('起点より前の時刻が届くと負になり、noNegative なら 0 にする', () => {
    const a = recorder({ maxDt: 0.1 });
    const b = recorder({ maxDt: 0.1, noNegative: true });
    a.loop.resume();
    b.loop.resume();
    runFrame(990);
    expect(a.dts).toEqual([-0.01]);
    expect(b.dts).toEqual([0]);
  });
});

describe('frameLoop の予約', () => {
  it('step が false を返すと、次のフレームを頼まない', () => {
    let go = true;
    const { loop, dts } = recorder({ maxDt: 0.1 }, () => go);
    loop.start();
    runFrame(2000);
    expect(frames.size).toBe(1);
    go = false;
    runFrame(2016);
    expect(frames.size).toBe(0);
    expect(dts).toHaveLength(2);
  });

  it('step が値を返さなければ回り続ける', () => {
    const loop = frameLoop(() => {}, { maxDt: 0.1 });
    loop.start();
    runFrame(2000);
    expect(frames.size).toBe(1);
  });

  it('start と resume は、頼んであれば重ねて頼まない', () => {
    const { loop } = recorder({ maxDt: 0.1 });
    loop.start();
    loop.start();
    expect(loop.resume()).toBe(false);
    expect(frames.size).toBe(1);
  });

  it('step の中で start しても、次のフレームは 1 つだけ', () => {
    const loop = frameLoop(
      () => {
        loop.start();
        return true;
      },
      { maxDt: 0.1 },
    );
    loop.start();
    runFrame(2000);
    expect(frames.size).toBe(1);
  });

  it('resume は起点を今にし、頼んである間は起点を変えない', () => {
    const { loop, dts } = recorder({ maxDt: 1 });
    expect(loop.resume()).toBe(true);
    clock = 1500;
    loop.resume();
    runFrame(1600);
    expect(dts).toEqual([0.6]);
  });

  it('start は起点を変えない', () => {
    let go = false;
    const { loop, dts } = recorder({ maxDt: 1 }, () => go);
    loop.start();
    runFrame(2000);
    go = true;
    loop.start();
    runFrame(2300);
    expect(dts).toEqual([0, 0.3]);
  });

  it('rebase は、頼んである間でも起点を今にする', () => {
    const { loop, dts } = recorder({ maxDt: 1 });
    loop.start();
    runFrame(2000);
    clock = 2100;
    loop.rebase();
    runFrame(2150);
    expect(dts).toEqual([0, 0.05]);
  });

  it('reset の後の dt は 0。step の中で呼んでも効く', () => {
    const { loop, dts } = recorder({ maxDt: 1 });
    loop.start();
    runFrame(2000);
    loop.reset();
    runFrame(2500);
    expect(dts).toEqual([0, 0]);

    const seen: number[] = [];
    const inner = frameLoop(
      (dt) => {
        seen.push(dt);
        inner.reset();
        return false;
      },
      { maxDt: 1 },
    );
    inner.start();
    runFrame(3000);
    inner.start();
    runFrame(3500);
    expect(seen).toEqual([0, 0]);
  });

  it('cancel は頼んだフレームを取り消し、また頼める', () => {
    const { loop, dts } = recorder({ maxDt: 1 });
    loop.start();
    loop.cancel();
    expect(frames.size).toBe(0);
    expect(loop.resume()).toBe(true);
    runFrame(1100);
    expect(dts).toEqual([0.1]);
  });
});
