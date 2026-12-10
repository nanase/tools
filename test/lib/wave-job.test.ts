import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serveRender, type WaveJob, WaveJobs } from '../../src/lib/acoustics/wave-job';
import type { WaveView } from '../../src/lib/acoustics/wave-view';

interface TestJob extends WaveJob {
  tag: string;
}

/** 枠（details）と WaveView の代わり。枠の開閉と、渡された音を控える */
function viewOf() {
  const handlers: (() => void)[] = [];
  const box = { open: false, addEventListener: (_t: string, f: () => void) => handlers.push(f) };
  const view = { box, fs: 48000, set: vi.fn() };
  return {
    box,
    view,
    asView: view as unknown as WaveView,
    /** 開閉の印（toggle）が届く */
    toggle: () => {
      for (const f of handlers) f();
    },
  };
}

/** Worker の代わり。送られたものを控え、返事は onmessage へ直接渡す */
function workerOf() {
  const w = {
    posted: [] as TestJob[],
    onmessage: null as ((e: { data: unknown }) => void) | null,
    postMessage(j: TestJob) {
      w.posted.push(j);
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
  it('枠が閉じている間は頼まず、開いたときに頼む', () => {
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

  it('最新の依頼への返事だけを描き、古い返事は捨てる', () => {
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

  it('Worker を作れず、メインスレッドの計算も渡されていなければ、何も描かない', () => {
    const v = viewOf();
    v.box.open = true;
    const jobs = new WaveJobs<TestJob>({
      view: v.asView,
      spawn: () => {
        throw new Error('作れません');
      },
      job: (id) => ({ id, fs: 48000, tag: 'a' }),
    });
    jobs.render();
    vi.advanceTimersByTime(60);
    expect(v.view.set).not.toHaveBeenCalled();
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
