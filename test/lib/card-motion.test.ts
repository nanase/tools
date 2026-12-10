import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArtModule } from '../../src/lib/cards/draw';

/* 図柄の読み込みは、試験ごとに失敗と成功を決める */
const load = vi.hoisted(() => vi.fn<() => Promise<ArtModule>>());
vi.mock('../../src/scripts/card-arts', () => ({ LOAD: { x: load } }));

const ART: ArtModule = { art: (t) => `t=${t}`, loop: 10 };

/** requestAnimationFrame に予約された描画 */
let frames: FrameRequestCallback[] = [];

beforeEach(() => {
  vi.resetModules();
  load.mockReset();
  frames = [];
  vi.stubGlobal('document', { querySelectorAll: () => [] });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const card = () => ({ dataset: { art: 'x' }, innerHTML: 'still' }) as unknown as SVGSVGElement;

/** 読み込みの成否が伝わるまで待つ */
const settle = () => new Promise((ok) => setTimeout(ok, 0));

const draw = () => {
  for (const f of frames.splice(0)) f(performance.now());
};

describe('カードの図柄の読み込み', () => {
  it('読めなかった図柄は止まっている絵のままで、次に乗せたときに読み直して動く', async () => {
    load.mockRejectedValueOnce(new Error('読めない')).mockResolvedValue(ART);
    const { play, drop } = await import('../../src/scripts/card-motion');
    const svg = card();

    play(svg);
    await settle();
    draw();
    expect(svg.innerHTML).toBe('still');

    drop(svg);
    play(svg);
    await settle();
    draw();
    expect(load).toHaveBeenCalledTimes(2);
    expect(svg.innerHTML).toMatch(/^t=/);
  });

  it('読めた図柄は読み直さない', async () => {
    load.mockResolvedValue(ART);
    const { play } = await import('../../src/scripts/card-motion');
    const svg = card();

    play(svg);
    await settle();
    play(svg);
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
