import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '../../src/lib/audio/deck';
import { ListenSource, type ListenState } from '../../src/lib/audio-input/listen-source';
import { fakeElement } from '../helpers/fake-element';

/* 選択肢は群ごとの処理を控え、録音は止める指示を数えるだけの代わりにする */
const { picks, stop } = vi.hoisted(() => ({ picks: [] as ((v: string) => void)[], stop: vi.fn() }));
vi.mock('../../src/lib/ui/choice', () => ({
  Choice: class {
    constructor(_: unknown, f: (v: string) => void) {
      picks.push(f);
    }
  },
}));
vi.mock('../../src/lib/audio-input/audio-file', () => ({ bindAudioFile: () => {} }));
vi.mock('../../src/lib/audio-input/recorder', () => ({
  Recorder: class {
    on = false;
    stop = stop;
  },
  bindRecorder: () => {},
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('入力の切り替えと録音', () => {
  it('マイクの準備中（録り始める前）に別の入力へ切り替えると、録音をやめる', () => {
    const el = fakeElement();
    vi.stubGlobal('document', { querySelector: () => el, addEventListener: () => {} });
    const s = { kind: 'mic', src: 'mix', f: 440, file: null, mic: null } as unknown as ListenState;
    new ListenSource(s, { deck: {} as Deck, max: 10, run: () => {} });
    const [pickKind] = picks;
    pickKind('mic');
    expect(stop).not.toHaveBeenCalled();
    pickKind('file');
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

describe('Worker へ送る音源', () => {
  it('同じ音源は 1 度だけ送り、控えを捨てると送り直す', () => {
    const el = fakeElement();
    vi.stubGlobal('document', { querySelector: () => el, addEventListener: () => {} });
    const s = { kind: 'test', src: 'mix', f: 440, file: null, mic: null } as unknown as ListenState;
    const input = new ListenSource(s, { deck: {} as Deck, max: 10, run: () => {} });
    const postMessage = vi.fn(),
      worker = { postMessage } as unknown as Worker;
    input.send(worker);
    input.send(worker);
    expect(postMessage).toHaveBeenCalledTimes(1);
    input.forget();
    input.send(worker);
    expect(postMessage).toHaveBeenCalledTimes(2);
  });
});
