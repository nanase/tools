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
  /* 取り消された更新は届かない */
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames[id - 1] = () => undefined;
  });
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

/** lose() を呼ぶと文脈を失う偽の文脈。失ったあとは、リンクの結果も記録も読めない（null と false） */
function lostGL() {
  const { gl: base } = fakeRenderGL();
  let lost = false;
  const gl = new Proxy(base, {
    get(t, k) {
      if (k === 'isContextLost') return () => lost;
      if (lost && (k === 'getProgramParameter' || k === 'getProgramInfoLog' || k === 'getShaderInfoLog'))
        return () => (k === 'getProgramParameter' ? false : null);
      return Reflect.get(t, k);
    },
  });
  return { gl, lose: () => (lost = true) };
}

describe('文脈の喪失', () => {
  it('準備の途中に失ったら、準備ができなかったとは知らせず、失ったと知らせる', async () => {
    const { gl, lose } = lostGL();
    const r = new Renderer(canvasOf(gl));
    const fatal = vi.fn(),
      lensFail = vi.fn(),
      onLost = vi.fn();
    r.onFail = fatal;
    r.onLensFail = lensFail;
    r.onLost = onLost;
    r.set(lensOf(2), VIEW);
    lose();
    await settle();
    /* 映像はまだ 1 度も出していない */
    expect(onLost).toHaveBeenCalledExactlyOnceWith(false);
    expect(fatal).not.toHaveBeenCalled();
    expect(lensFail).not.toHaveBeenCalled();
  });

  it('映像を出したあとに失ったら、出したことを添えて知らせる', async () => {
    const { gl } = lostGL();
    const r = new Renderer(canvasOf(gl));
    const onLost = vi.fn();
    r.onLost = onLost;
    r.set(lensOf(2), VIEW);
    await settle();
    r.lose();
    expect(onLost).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('失ったあとは、画面の更新も待ちの知らせも続けない', async () => {
    const { gl } = lostGL();
    const r = new Renderer(canvasOf(gl));
    const wait = vi.fn();
    r.onWait = wait;
    r.set(lensOf(2), VIEW);
    frames.shift()?.(1000);
    expect(wait).toHaveBeenLastCalledWith(true);
    wait.mockClear();
    r.lose();
    /* 準備が終わっても、頼まれていた更新が届いても、描き直しを頼まない */
    frames.length = 0;
    await settle();
    r.redraw();
    r.set(lensOf(3), VIEW);
    expect(frames).toHaveLength(0);
    expect(wait).not.toHaveBeenCalled();
  });

  it('失ったあとに描いたものは出したことにしない（画面に届かない）', async () => {
    const { gl, lose } = lostGL();
    const r = new Renderer(canvasOf(gl));
    const onLost = vi.fn();
    r.onLost = onLost;
    r.set(lensOf(2), VIEW);
    /* 追跡のシェーダの準備を始め（1 回目の更新）、終わったところで失う。次の更新の描画は画面に届かない */
    frames.shift()?.(1000);
    await vi.advanceTimersByTimeAsync(300);
    lose();
    frames.shift()?.(1030);
    r.lose();
    expect(onLost).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('失ったと何度知らされても、知らせは 1 回', () => {
    const { gl } = lostGL();
    const r = new Renderer(canvasOf(gl));
    const onLost = vi.fn();
    r.onLost = onLost;
    r.lose();
    r.lose();
    expect(onLost).toHaveBeenCalledOnce();
  });
});
