/**
 * レンズの映像の描画。追跡のシェーダは面の数ごとに用意するので、1 本の準備に失敗したときは、
 * その面の数のレンズだけが映像を出せない。ほかのレンズへ替えれば映像が戻る
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type LensU, Renderer, type ViewU } from '../src/tools/lens/render';
import { canvasOf, fakeRenderGL } from './helpers/fake-gl';

const lensOf = (ns: number): LensU => ({
  ns,
  S: new Float32Array(ns * 4),
  B: new Float32Array(ns * 4),
  C: new Float32Array(ns * 4),
  P: new Float32Array(4),
  hmax: 1,
  opt: [0, 0, 1, 0],
  stop: [1, 0, 1],
  mode: 0,
  ideal: [0, 0, 0, 0],
  chrom: false,
});
const VIEW: ViewU = { view: [0, 0, 1, 1], right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, 1], eye: [0, 0, 0], tod: 0 };

/** 画面の更新を頼まれたら控える。tick で 1 回進める */
let frames: ((t: number) => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => frames.push(f));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
    },
  );
  vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** シェーダの準備を待つ時間（約 150 ms）を 300 ms ずつ 4 回進め、そのたびに控えた更新を最大 5 回進める */
async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await vi.advanceTimersByTimeAsync(300);
    for (let n = 0; n < 5 && frames.length; n++) frames.shift()?.(1000 * (i + 1) + n * 30);
  }
}

/** 表示用のシェーダは 1 本目、最初に使うレンズの追跡のシェーダが 2 本目（2 本目だけ失敗する） */
function setup() {
  const { gl } = fakeRenderGL('second');
  const r = new Renderer(canvasOf(gl));
  const events: (string | unknown)[] = [];
  r.onFail = (e) => events.push(['fatal', e]);
  r.onLensFail = (failed, e) => events.push(failed ? ['lens', e] : 'ok');
  return { r, events };
}

describe('追跡のシェーダ 1 本の準備の失敗', () => {
  it('そのレンズが映像を出せないと知らせ、全体の失敗にはしない', async () => {
    const { r, events } = setup();
    r.set(lensOf(2), VIEW);
    await settle();
    expect(events).toHaveLength(1);
    const [kind, e] = events[0] as [string, Error];
    expect(kind).toBe('lens');
    expect(e.message).toBe('second log');
  });

  it('ほかの面の数のレンズへ替えると、映像が戻る', async () => {
    const { r, events } = setup();
    const done = vi.fn();
    r.onProgress = done;
    r.set(lensOf(2), VIEW);
    await settle();
    expect(done).not.toHaveBeenCalled();
    r.set(lensOf(3), VIEW);
    await settle();
    expect(events[1]).toBe('ok');
    expect(done).toHaveBeenCalled();
  });

  it('失敗したレンズへ戻すと、同じ知らせがまた出る（作り直しはしない）', async () => {
    const { r, events } = setup();
    r.set(lensOf(2), VIEW);
    await settle();
    r.set(lensOf(3), VIEW);
    await settle();
    r.set(lensOf(2), VIEW);
    await settle();
    expect(events).toHaveLength(3);
    expect(events[2]).toEqual(events[0]);
  });

  it('同じレンズのまま描き直しても、同じ知らせを重ねて出さない', async () => {
    const { r, events } = setup();
    r.set(lensOf(2), VIEW);
    await settle();
    r.redraw();
    r.set(lensOf(2), VIEW);
    await settle();
    expect(events).toHaveLength(1);
  });
});

describe('表示用のシェーダの準備の失敗', () => {
  it('映像を出せないので、全体の失敗として知らせる', async () => {
    const { gl } = fakeRenderGL('link');
    const r = new Renderer(canvasOf(gl));
    const fatal = vi.fn();
    r.onFail = fatal;
    await settle();
    expect(fatal).toHaveBeenCalledOnce();
  });
});
