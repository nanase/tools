import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serveRender, type WaveJob, WaveJobs } from '../../src/lib/acoustics/wave-job';
import type { WaveView } from '../../src/lib/acoustics/wave-view';

interface TestJob extends WaveJob {
  tag: string;
}

/** パネル（details）と WaveView の代わり。パネルの開閉と、渡された音を記録する */
function viewOf() {
  const handlers: (() => void)[] = [];
  const box = {
    open: false,
    /** 見出しで閉じる動きの間のフラグ（data-closing）が入る */
    dataset: {} as Record<string, string>,
    addEventListener: (_t: string, f: () => void) => handlers.push(f),
  };
  const view = { box, fs: 48000, set: vi.fn(), fail: vi.fn() };
  const toggle = () => {
    for (const f of handlers) f();
  };
  return {
    box,
    view,
    asView: view as unknown as WaveView,
    /** 開閉のイベント（toggle）が届く */
    toggle,
    /** 閉じて開き直す */
    reopen: () => {
      box.open = false;
      toggle();
      box.open = true;
      toggle();
    },
  };
}

/** Worker の代わり。送られたものを記録し、応答は onmessage へ直接渡し、失敗は crash で起こす */
function workerOf() {
  const w = {
    posted: [] as TestJob[],
    onmessage: null as ((e: { data: unknown }) => void) | null,
    onerror: null as ((e: { preventDefault: () => void }) => void) | null,
    terminated: false,
    postMessage(j: TestJob) {
      w.posted.push(j);
    },
    terminate() {
      w.terminated = true;
    },
    crash() {
      w.onerror?.({ preventDefault: () => undefined });
    },
  };
  return w;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WaveJobs', () => {
  it('パネルが閉じている間は頼まず、開いたときに頼む', () => {
    const v = viewOf(),
      w = workerOf(),
      job = vi.fn((id: number): TestJob => ({ id, fs: 44100, tag: 'a' }));
    const jobs = new WaveJobs<TestJob>({ view: v.asView, spawn: () => w as unknown as Worker, job });
    jobs.render();
    vi.advanceTimersByTime(200);
    expect(job).not.toHaveBeenCalled();
    v.box.open = true;
    v.toggle();
    vi.advanceTimersByTime(59);
    expect(job).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(job).toHaveBeenCalledWith(1);
    expect(w.posted).toEqual([{ id: 1, fs: 44100, tag: 'a' }]);
    /* 頼む前に、描く側のサンプリング周波数を新しい値にする */
    expect(v.view.fs).toBe(44100);
  });

  it('頼みが続いたら、最後から 60 ms 待って 1 回だけ頼む', () => {
    const v = viewOf(),
      w = workerOf(),
      job = vi.fn((id: number): TestJob => ({ id, fs: 48000, tag: 'a' }));
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({ view: v.asView, spawn: () => w as unknown as Worker, job });
    jobs.render();
    vi.advanceTimersByTime(40);
    jobs.render();
    vi.advanceTimersByTime(40);
    expect(job).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20);
    expect(job).toHaveBeenCalledTimes(1);
  });

  it('開閉しても、計算し直す必要がなければ頼まない', () => {
    const v = viewOf(),
      w = workerOf(),
      job = vi.fn((id: number): TestJob => ({ id, fs: 48000, tag: 'a' }));
    new WaveJobs<TestJob>({ view: v.asView, spawn: () => w as unknown as Worker, job });
    v.box.open = true;
    v.toggle();
    vi.advanceTimersByTime(60);
    expect(job).toHaveBeenCalledTimes(1);
    v.toggle();
    vi.advanceTimersByTime(200);
    expect(job).toHaveBeenCalledTimes(1);
  });

  it('頼むまで待つ間に閉じたら頼まず、開いたときに頼む', () => {
    const v = viewOf(),
      w = workerOf(),
      job = vi.fn((id: number): TestJob => ({ id, fs: 48000, tag: 'a' }));
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({ view: v.asView, spawn: () => w as unknown as Worker, job });
    jobs.render();
    vi.advanceTimersByTime(30);
    v.box.open = false;
    v.toggle();
    vi.advanceTimersByTime(200);
    expect(job).not.toHaveBeenCalled();
    v.box.open = true;
    v.toggle();
    vi.advanceTimersByTime(60);
    expect(w.posted.map((j) => j.id)).toEqual([1]);
  });

  it('開いている間に頼まないと決めた（null）ら、開き直したときにもう一度作る', () => {
    const v = viewOf(),
      w = workerOf();
    let ask = false;
    const job = vi.fn((id: number): TestJob | null => (ask ? { id, fs: 48000, tag: 'a' } : null));
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({ view: v.asView, spawn: () => w as unknown as Worker, job });
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(w.posted).toEqual([]);
    ask = true;
    v.box.open = false;
    v.toggle();
    v.box.open = true;
    v.toggle();
    vi.advanceTimersByTime(60);
    expect(w.posted.map((j) => j.id)).toEqual([1]);
  });

  it('最新の依頼への応答だけを描き、古い応答は捨てる', () => {
    const v = viewOf(),
      w = workerOf(),
      y1 = new Float32Array(4),
      y2 = new Float32Array(4);
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({
      view: v.asView,
      spawn: () => w as unknown as Worker,
      job: (id) => ({ id, fs: 48000, tag: 'a' }),
    });
    jobs.render();
    vi.advanceTimersByTime(60);
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(w.posted.map((j) => j.id)).toEqual([1, 2]);
    w.onmessage?.({ data: { id: 1, y: y1 } });
    expect(v.view.set).not.toHaveBeenCalled();
    w.onmessage?.({ data: { id: 2, y: y2 } });
    expect(v.view.set).toHaveBeenCalledWith(y2, 48000, undefined);
  });

  it('スペクトルを取る範囲を、音とサンプリング周波数から決められる', () => {
    const v = viewOf(),
      w = workerOf(),
      y = new Float32Array(10),
      seg = vi.fn((a: Float32Array) => a.subarray(2, 5));
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({
      view: v.asView,
      spawn: () => w as unknown as Worker,
      job: (id) => ({ id, fs: 8000, tag: 'a' }),
      seg,
    });
    jobs.render();
    vi.advanceTimersByTime(60);
    w.onmessage?.({ data: { id: 1, y } });
    expect(seg).toHaveBeenCalledWith(y, 8000);
    const got = v.view.set.mock.calls[0][2] as Float32Array;
    expect(got.length).toBe(3);
  });

  it('頼まないと決めた（null）ときは、番号を進めない', () => {
    const v = viewOf(),
      w = workerOf();
    let ask = false;
    const job = vi.fn((id: number): TestJob | null => (ask ? { id, fs: 48000, tag: 'a' } : null));
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({ view: v.asView, spawn: () => w as unknown as Worker, job });
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(w.posted).toEqual([]);
    ask = true;
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(job).toHaveBeenLastCalledWith(1);
    expect(w.posted.map((j) => j.id)).toEqual([1]);
  });

  it('Worker を作れなければ、メインスレッドで計算して描く。次の依頼でまた作ってみる', () => {
    const v = viewOf(),
      w = workerOf(),
      y = new Float32Array(3);
    let ok = false;
    const spawn = vi.fn(() => {
      if (!ok) throw new Error('作れません');
      return w as unknown as Worker;
    });
    const local = vi.fn(() => y);
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({
      view: v.asView,
      spawn,
      job: (id) => ({ id, fs: 48000, tag: 'a' }),
      local,
    });
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(local).toHaveBeenCalledTimes(1);
    expect(v.view.set).toHaveBeenCalledWith(y, 48000, undefined);
    ok = true;
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(w.posted.map((j) => j.id)).toEqual([2]);
    expect(local).toHaveBeenCalledTimes(1);
  });

  it('Worker を作れず、メインスレッドの計算も渡されていなければ、知らせて、開き直したら頼み直す', () => {
    const v = viewOf(),
      w = workerOf();
    let ok = false;
    const spawn = vi.fn(() => {
      if (!ok) throw new Error('作れません');
      return w as unknown as Worker;
    });
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({ view: v.asView, spawn, job: (id) => ({ id, fs: 48000, tag: 'a' }) });
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(v.view.set).not.toHaveBeenCalled();
    expect(v.view.fail).toHaveBeenCalledTimes(1);
    ok = true;
    v.reopen();
    vi.advanceTimersByTime(60);
    expect(w.posted.map((j) => j.id)).toEqual([2]);
  });

  it('メインスレッドの計算も失敗したら、知らせて、開き直したら頼み直す', () => {
    const v = viewOf();
    const local = vi.fn((): Float32Array => {
      throw new Error('計算できません');
    });
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({
      view: v.asView,
      spawn: () => {
        throw new Error('作れません');
      },
      job: (id) => ({ id, fs: 48000, tag: 'a' }),
      local,
    });
    jobs.render();
    expect(() => vi.advanceTimersByTime(60)).toThrow('計算できません');
    expect(v.view.fail).toHaveBeenCalledTimes(1);
    v.toggle();
    expect(() => vi.advanceTimersByTime(60)).toThrow('計算できません');
    expect(local).toHaveBeenCalledTimes(2);
  });

  it('見出しで閉じる動きの間は頼まず、開き直したときに頼む', () => {
    const v = viewOf(),
      w = workerOf(),
      job = vi.fn((id: number): TestJob => ({ id, fs: 48000, tag: 'a' }));
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({ view: v.asView, spawn: () => w as unknown as Worker, job });
    jobs.render();
    vi.advanceTimersByTime(30);
    /* 動きが終わるまで、パネルは open のまま */
    v.box.dataset.closing = '1';
    vi.advanceTimersByTime(200);
    expect(job).not.toHaveBeenCalled();
    jobs.render();
    vi.advanceTimersByTime(200);
    expect(job).not.toHaveBeenCalled();
    delete v.box.dataset.closing;
    v.reopen();
    vi.advanceTimersByTime(60);
    expect(w.posted.map((j) => j.id)).toEqual([1]);
  });

  it.each([
    ['次の依頼をためている間', true],
    ['枠を閉じて状態を変えた後', false],
  ])('%sに届いた前の状態の返事は描かない', (_, open) => {
    const v = viewOf(),
      w = workerOf();
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({
      view: v.asView,
      spawn: () => w as unknown as Worker,
      job: (id) => ({ id, fs: 48000, tag: 'a' }),
    });
    jobs.render();
    vi.advanceTimersByTime(60);
    v.box.open = open;
    jobs.render();
    w.onmessage?.({ data: { id: 1, y: new Float32Array(4) } });
    expect(v.view.set).not.toHaveBeenCalled();
  });

  it('次の状態の依頼を作らなかった（null）ときも、前の状態の応答は描かない', () => {
    const v = viewOf(),
      w = workerOf();
    let ask = true;
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({
      view: v.asView,
      spawn: () => w as unknown as Worker,
      job: (id) => (ask ? { id, fs: 48000, tag: 'a' } : null),
    });
    jobs.render();
    vi.advanceTimersByTime(60);
    ask = false;
    jobs.render();
    vi.advanceTimersByTime(60);
    w.onmessage?.({ data: { id: 1, y: new Float32Array(4) } });
    expect(v.view.set).not.toHaveBeenCalled();
  });

  it('状態を変えずに閉じた後に届いた応答は描き、開き直しても頼み直さない', () => {
    const v = viewOf(),
      w = workerOf();
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({
      view: v.asView,
      spawn: () => w as unknown as Worker,
      job: (id) => ({ id, fs: 48000, tag: 'a' }),
    });
    jobs.render();
    vi.advanceTimersByTime(60);
    v.box.open = false;
    v.toggle();
    w.onmessage?.({ data: { id: 1, y: new Float32Array(4) } });
    expect(v.view.set).toHaveBeenCalledTimes(1);
    v.box.open = true;
    v.toggle();
    vi.advanceTimersByTime(60);
    expect(w.posted).toHaveLength(1);
  });
});

describe('WaveJobs の Worker が作った後に失敗したとき', () => {
  /** 作った順に Worker の代わりを渡す WaveJobs。開いたパネルで、最初の依頼まで進める */
  function started(local?: (j: TestJob) => Float32Array) {
    const v = viewOf(),
      workers: ReturnType<typeof workerOf>[] = [];
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({
      view: v.asView,
      spawn: () => {
        const w = workerOf();
        workers.push(w);
        return w as unknown as Worker;
      },
      job: (id) => ({ id, fs: 48000, tag: 'a' }),
      local,
    });
    jobs.render();
    vi.advanceTimersByTime(60);
    return { v, jobs, workers };
  }

  it('失敗を知らせて、次の依頼は Worker を作り直して頼む', () => {
    const { v, jobs, workers } = started();
    workers[0].crash();
    expect(workers[0].terminated).toBe(true);
    expect(v.view.fail).toHaveBeenCalledTimes(1);
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(workers[1].posted.map((j) => j.id)).toEqual([2]);
  });

  it('状態を変えなくても、開き直したら頼み直す', () => {
    const { v, workers } = started();
    workers[0].crash();
    v.reopen();
    vi.advanceTimersByTime(60);
    expect(workers[1].posted.map((j) => j.id)).toEqual([2]);
  });

  it('メインスレッドの計算があれば、待っていた依頼を計算して描き、知らせない', () => {
    const y = new Float32Array(3),
      local = vi.fn(() => y);
    const { v, workers } = started(local);
    workers[0].crash();
    expect(local).toHaveBeenCalledWith({ id: 1, fs: 48000, tag: 'a' });
    expect(v.view.set).toHaveBeenCalledWith(y, 48000, undefined);
    expect(v.view.fail).not.toHaveBeenCalled();
  });

  it('閉じている間の失敗では計算せず、開き直したら頼み直す', () => {
    const local = vi.fn(() => new Float32Array(3));
    const { v, workers } = started(local);
    v.box.open = false;
    v.toggle();
    workers[0].crash();
    expect(local).not.toHaveBeenCalled();
    v.box.open = true;
    v.toggle();
    vi.advanceTimersByTime(60);
    expect(workers[1].posted.map((j) => j.id)).toEqual([2]);
  });

  it('応答を受け取った後の失敗は、知らせない', () => {
    const { v, jobs, workers } = started();
    workers[0].onmessage?.({ data: { id: 1, y: new Float32Array(4) } });
    workers[0].crash();
    expect(v.view.fail).not.toHaveBeenCalled();
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(workers[1].posted.map((j) => j.id)).toEqual([2]);
  });

  it('前の依頼の応答も待っている間の失敗は知らせず、最新の依頼を作り直した Worker へ 1 度だけ送る', () => {
    const { v, jobs, workers } = started();
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(workers[0].posted.map((j) => j.id)).toEqual([1, 2]);
    workers[0].crash();
    expect(v.view.fail).not.toHaveBeenCalled();
    expect(workers[1].posted.map((j) => j.id)).toEqual([2]);
    /* 捨てた Worker の遅れた応答は、送り直した依頼の応答待ちに数えない */
    workers[0].onmessage?.({ data: { id: 1, y: new Float32Array(4) } });
    /* 送り直した依頼も失敗したら、知らせる */
    workers[1].crash();
    expect(v.view.fail).toHaveBeenCalledTimes(1);
    expect(workers).toHaveLength(2);
  });

  it('次の依頼をためている間の失敗は知らせず、作り直して頼む', () => {
    const { v, jobs, workers } = started();
    jobs.render();
    workers[0].crash();
    expect(v.view.fail).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60);
    expect(workers[1].posted.map((j) => j.id)).toEqual([2]);
  });
});

describe('serveRender', () => {
  it('Worker の中（document がない）では、依頼を計算して、音を譲渡して返す', () => {
    const self = { onmessage: null as ((e: { data: TestJob }) => void) | null };
    const post = vi.fn();
    vi.stubGlobal('self', self);
    vi.stubGlobal('postMessage', post);
    const y = new Float32Array(5);
    const render = vi.fn(() => y);
    serveRender<TestJob>(render);
    const j: TestJob = { id: 7, fs: 48000, tag: 'a' };
    self.onmessage?.({ data: j });
    expect(render).toHaveBeenCalledWith(j);
    expect(post).toHaveBeenCalledWith({ id: 7, y }, { transfer: [y.buffer] });
  });

  it('メインスレッド（document がある）で読み込んだときは、何も受けない', () => {
    const self = { onmessage: null as unknown };
    vi.stubGlobal('self', self);
    vi.stubGlobal('document', {});
    serveRender<TestJob>(() => new Float32Array(1));
    expect(self.onmessage).toBeNull();
  });
});
