import { afterEach, describe, expect, it, vi } from 'vitest';
import { Deck } from '../../src/lib/audio/deck';

interface Src {
  buffer: { length: number; sampleRate: number; channels: Float32Array[] } | null;
  loop: boolean;
  started: [number, number][];
  stopped: number[];
  connect: (d: unknown) => unknown;
  start: (t: number, off: number) => void;
  stop: (t: number) => void;
}

/** 時刻を手で進められる AudioContext の代わり */
function fakeContext() {
  const sources: Src[] = [];
  const state = { time: 10 };
  const node = () => ({
    gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} },
    connect: (d: unknown) => d,
  });
  class Ctx {
    destination = {};
    get currentTime() {
      return state.time;
    }
    resume = async () => {};
    suspend = async () => {};
    createGain = node;
    createBuffer = (n: number, length: number, sampleRate: number) => {
      const channels = Array.from({ length: n }, () => new Float32Array(length));
      return { length, sampleRate, channels, copyToChannel: (x: Float32Array, i: number) => channels[i].set(x) };
    };
    createBufferSource = () => {
      const s: Src = {
        buffer: null,
        loop: false,
        started: [],
        stopped: [],
        connect: (d) => d,
        start: (t, off) => s.started.push([t, off]),
        stop: (t) => s.stopped.push(t),
      };
      sources.push(s);
      return s;
    };
  }
  return { Ctx, sources, state };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function deck() {
  const f = fakeContext();
  vi.stubGlobal('AudioContext', f.Ctx);
  const d = new Deck();
  d.set([new Float32Array(48000 * 2), [new Float32Array(48000 * 2), new Float32Array(48000 * 2)]], 48000);
  return { d, ...f };
}

describe('Deck', () => {
  it('列の長さが 1 周の長さになる', () => {
    expect(deck().d.dur).toBe(2);
  });
  it('鳴らすと、選んだ列を繰り返す音として今の位置から始める', async () => {
    const { d, sources } = deck();
    d.select(0);
    await d.play();
    expect(d.playing).toBe(true);
    expect(sources).toHaveLength(1);
    expect(sources[0].loop).toBe(true);
    /* 鳴らし始めるまでの余裕 12 ms の分だけ先の位置から入る */
    expect(sources[0].started[0][1]).toBeCloseTo(0.012, 9);
    expect(sources[0].buffer?.channels).toHaveLength(1);
  });
  it('チャンネルごとの列は、そのチャンネル数のバッファにする', async () => {
    const { d, sources } = deck();
    d.select(1);
    await d.play();
    expect(sources[0].buffer?.channels).toHaveLength(2);
  });
  it('位置は 1 周で巻き戻り、止めるとそこで留まる', async () => {
    const { d, state } = deck();
    d.select(0);
    await d.play();
    state.time += 2.5;
    expect(d.pos()).toBeCloseTo(0.5, 9);
    d.pause();
    state.time += 5;
    expect(d.playing).toBe(false);
    expect(d.pos()).toBeCloseTo(0.5, 9);
  });
  it('位置を動かすと、鳴っていればその位置から音を入れ替える', async () => {
    const { d, sources } = deck();
    d.select(0);
    await d.play();
    d.seek(1.25);
    expect(sources).toHaveLength(2);
    expect(sources[1].started[0][1]).toBeCloseTo(1.262, 9);
    expect(sources[0].stopped).toHaveLength(1);
  });
  it('止まっているときの位置は、0 から 1 周の長さまでに収める', () => {
    const { d } = deck();
    d.seek(99);
    expect(d.pos()).toBe(2);
    d.seek(-1);
    expect(d.pos()).toBe(0);
  });
  it('列を切り替えると、位置を保ったまま別の音へ入れ替える', async () => {
    const { d, sources, state } = deck();
    d.select(0);
    await d.play();
    state.time += 0.5;
    d.select(1);
    expect(d.sel).toBe(1);
    expect(sources).toHaveLength(2);
    expect(sources[1].started[0][1]).toBeCloseTo(0.5 + 0.012, 6);
  });
  it('音を入れ替えても、止まっていれば鳴らさない', () => {
    const { d, sources } = deck();
    d.set([new Float32Array(100)], 8000);
    expect(sources).toHaveLength(0);
    expect(d.dur).toBeCloseTo(100 / 8000, 12);
  });
  it('鳴っている間に列が無くなると、前の音を止めて再生を終える', async () => {
    const { d, sources, state } = deck();
    d.select(0);
    await d.play();
    state.time += 0.5;
    const seen: boolean[] = [];
    d.onState = () => seen.push(d.playing);
    d.set([], 48000);
    expect(sources[0].stopped).toHaveLength(1);
    expect(d.playing).toBe(false);
    expect(d.pos()).toBe(0);
    expect(seen.at(-1)).toBe(false);
  });
  it('鳴らし始めを待つ間に列が無くなったら、鳴らし始めない', async () => {
    const { d, sources } = deck();
    const wait = d.play();
    d.set([], 48000);
    await wait;
    expect(d.playing).toBe(false);
    expect(sources).toHaveLength(0);
  });
  it.each([
    ['止める', (d: Deck) => d.pause()],
    ['画面を隠す', (d: Deck) => d.suspend()],
    ['再生ボタンをもう一度押す', (d: Deck) => d.toggle()],
  ])('鳴らし始めを待つ間に%sと、鳴らし始めない', async (_, act) => {
    const { d, sources } = deck();
    d.select(0);
    const wait = d.play();
    act(d);
    await wait;
    expect(d.playing).toBe(false);
    expect(sources).toHaveLength(0);
  });
  it('鳴らし始めを待つ間は待っていることを知らせ、取り消すとそれも知らせる', async () => {
    const { d } = deck();
    const seen: boolean[] = [];
    d.onState = () => seen.push(d.starting);
    const wait = d.play();
    d.pause();
    await wait;
    expect(seen).toEqual([true, false]);
  });
  it('待ちを取り消した後でも、もう一度鳴らせる', async () => {
    const { d, sources } = deck();
    d.select(0);
    const wait = d.play();
    d.pause();
    await wait;
    await d.play();
    expect(d.playing).toBe(true);
    expect(sources).toHaveLength(1);
  });
  it('鳴らしてはいけない間は鳴らし始めず、終われば鳴らせる', async () => {
    const { d, sources } = deck();
    d.select(0);
    let blocked = true;
    d.blocked = () => blocked;
    d.toggle();
    await d.play();
    expect(d.starting).toBe(false);
    expect(d.playing).toBe(false);
    expect(sources).toHaveLength(0);
    blocked = false;
    await d.play();
    expect(d.playing).toBe(true);
  });
  it('AudioContext が無い環境では鳴らさない', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const d = new Deck();
    d.set([new Float32Array(10)], 8000);
    await d.play();
    expect(d.playing).toBe(false);
    expect(d.ctx()).toBeNull();
  });
});
