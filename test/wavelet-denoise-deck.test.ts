import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Deck as Playable } from '../src/tools/wavelet-denoise/deck';
import { stubAudio } from './helpers/fake-audio';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 偽の AudioContext で鳴らせる再生。AudioContext の作り方は読み込むときに決まるので、置いてから読み込む */
async function deck() {
  stubAudio();
  const sources: unknown[] = [];
  Object.assign(AudioContext.prototype, {
    createBuffer: () => ({ copyToChannel: () => {}, duration: 1 }),
    createBufferSource: () => {
      const s = { connect: () => ({ connect: () => {} }), start: () => {}, stop: () => {}, disconnect: () => {} };
      sources.push(s);
      return s;
    },
  });
  vi.resetModules();
  const { Deck } = await import('../src/tools/wavelet-denoise/deck');
  const d = new Deck();
  d.set([new Float32Array(48000)], 48000);
  const seen: boolean[] = [];
  d.onState = () => seen.push(d.playing);
  return { d, seen, sources };
}

describe('雑音除去と圧縮の再生', () => {
  it('鳴っている間に音が無くなると、止まったことを知らせる', async () => {
    const { d, seen } = await deck();
    await d.play();
    d.set([], 48000);
    expect(d.playing).toBe(false);
    expect(seen.at(-1)).toBe(false);
  });
  it('鳴らし始めを待つ間に音が無くなったら、鳴らし始めない', async () => {
    const { d, sources } = await deck();
    const wait = d.play();
    d.set([], 48000);
    await wait;
    expect(d.playing).toBe(false);
    expect(sources).toHaveLength(0);
  });
  it('音が無い間も、選んでいる音を変えない', async () => {
    const { d } = await deck();
    const x = new Float32Array(48000);
    d.select(2);
    d.set([], 48000);
    expect(d.sel).toBe(2);
    d.set([x, x, x], 48000);
    expect(d.sel).toBe(2);
  });
  it('選んでいる番号の音が無くなったら、先頭の音にする', async () => {
    const { d } = await deck();
    const x = new Float32Array(48000);
    d.select(3);
    d.set([x, x, x], 48000);
    expect(d.sel).toBe(0);
  });
  it.each([
    ['止める', (d: Playable) => d.pause()],
    ['画面を隠す', (d: Playable) => d.suspend()],
    ['再生ボタンをもう一度押す', (d: Playable) => d.toggle()],
  ])('鳴らし始めを待つ間に%sと、鳴らし始めない', async (_, act) => {
    const { d, sources } = await deck();
    const wait = d.play();
    act(d);
    await wait;
    expect(d.playing).toBe(false);
    expect(sources).toHaveLength(0);
  });
  it('音の入れ替えで鳴らし直す間に止めると、鳴らし直さず、止まったことを知らせる', async () => {
    const { d, seen, sources } = await deck();
    await d.play();
    d.set([new Float32Array(48000)], 48000);
    d.toggle();
    await Promise.resolve();
    expect(d.playing).toBe(false);
    expect(sources).toHaveLength(1);
    expect(seen.at(-1)).toBe(false);
  });
  it('位置を移して鳴らし直す間に止めると、移した位置で止まる', async () => {
    const { d } = await deck();
    await d.play();
    d.seek(0.5);
    d.pause();
    expect(d.pos()).toBeCloseTo(0.5, 9);
  });
  it('鳴らし始めを待つ間に音が無くなったら、音が戻っても鳴らし始めない', async () => {
    const { d, sources } = await deck();
    const wait = d.play();
    d.set([], 48000);
    d.set([new Float32Array(48000)], 48000);
    await wait;
    expect(d.playing).toBe(false);
    expect(sources).toHaveLength(0);
  });
  it('鳴らしてはいけない間は鳴らし始めず、終われば鳴らせる', async () => {
    const { d, sources } = await deck();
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
});
