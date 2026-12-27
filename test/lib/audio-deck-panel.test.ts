import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '../../src/lib/audio/deck';
import { DeckPanel } from '../../src/lib/audio/deck-panel';
import { fakeElement } from '../helpers/fake-element';

/* 描く関数は、呼ばれた順を記録するだけの代わりにする */
const { drawn } = vi.hoisted(() => ({ drawn: [] as string[] }));
vi.mock('../../src/lib/gfx/wave-canvas', () => ({
  COL: { ink3: '' },
  readCols: () => {},
  drawOverview: () => drawn.push('wave'),
  clearedSurface: () => drawn.push('clear'),
}));
vi.mock('../../src/lib/ui/theme', () => ({ onThemeChange: () => {} }));

const stubObserver = () =>
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
    },
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DeckPanel の全体の波形', () => {
  it('鳴らす音が無くなると、前の波形を消す', () => {
    const el = fakeElement();
    vi.stubGlobal('document', { querySelector: () => el, querySelectorAll: () => [] });
    stubObserver();
    const deck = { cur: new Float32Array(8) as Float32Array | null, dur: 1, pos: () => 0 };
    const panel = new DeckPanel(deck as unknown as Deck, { root: el as unknown as Element });
    panel.paint();
    expect(drawn).toEqual(['wave']);
    deck.cur = null;
    deck.dur = 0;
    panel.paint();
    panel.paint();
    expect(drawn).toEqual(['wave', 'clear']);
  });
});

describe('DeckPanel の隠れている間の全体の波形', () => {
  it('パネルを閉じている間に音が替わったら、開いたときに替わった音を描く', () => {
    const el = fakeElement();
    let shown = 1;
    el.getClientRects = () => ({ length: shown });
    vi.stubGlobal('document', { querySelector: () => el, querySelectorAll: () => [] });
    stubObserver();
    const deck = { cur: new Float32Array(8) as Float32Array | null, dur: 1, pos: () => 0 };
    const panel = new DeckPanel(deck as unknown as Deck, { root: el as unknown as Element });
    drawn.length = 0;
    panel.paint();
    expect(drawn).toEqual(['wave']);
    shown = 0;
    deck.cur = new Float32Array(8);
    panel.paint();
    panel.paint();
    expect(drawn).toEqual(['wave']);
    shown = 1;
    panel.paint();
    expect(drawn).toEqual(['wave', 'wave']);
    panel.paint();
    expect(drawn).toEqual(['wave', 'wave']);
  });
  it('パネルを閉じている間に音が無くなったら、開いたときに前の波形を消す', () => {
    const el = fakeElement();
    let shown = 1;
    el.getClientRects = () => ({ length: shown });
    vi.stubGlobal('document', { querySelector: () => el, querySelectorAll: () => [] });
    stubObserver();
    const deck = { cur: new Float32Array(8) as Float32Array | null, dur: 1, pos: () => 0 };
    const panel = new DeckPanel(deck as unknown as Deck, { root: el as unknown as Element });
    drawn.length = 0;
    panel.paint();
    shown = 0;
    deck.cur = null;
    deck.dur = 0;
    panel.paint();
    shown = 1;
    panel.paint();
    expect(drawn).toEqual(['wave', 'clear']);
  });
});

describe('DeckPanel のページごとの違い', () => {
  it('渡したクラスのキーを引き、Deck の状態が変わるたびに知らせる', () => {
    const el = fakeElement(),
      asked: string[] = [];
    vi.stubGlobal('document', {
      querySelector: () => el,
      querySelectorAll: (s: string) => {
        asked.push(s);
        return [];
      },
    });
    stubObserver();
    const deck = { playing: false, starting: false, sel: 0, onState: () => {} },
      onState = vi.fn();
    new DeckPanel(deck as unknown as Deck, { root: el as unknown as Element, keyClass: 'mp3-key', onState });
    expect(asked).toEqual(['#ls-keys .mp3-key']);
    deck.onState();
    expect(onState).toHaveBeenCalledTimes(1);
  });
});
