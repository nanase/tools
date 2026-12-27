import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '../../src/lib/audio/deck';
import { PlayOnPick } from '../../src/lib/audio/play-on-pick';
import { ListenSource, type ListenState } from '../../src/lib/audio-input/listen-source';
import { fakeElement } from '../helpers/fake-element';

/* 選択肢は群ごとの処理を記録し、録音は止める指示を数えるだけの代わりにする */
const { picks, stop, rec, file, ui } = vi.hoisted(() => ({
  picks: [] as ((v: string) => void)[],
  stop: vi.fn(),
  rec: { on: false, preparing: false, used: false },
  /* 読み込みへ渡した設定と、入力を変えたあとに呼ばれた回数 */
  file: { opts: null as unknown, switched: 0 },
  /** 録音のボタンへ渡した設定 */
  ui: { before: () => {} },
}));
vi.mock('../../src/lib/ui/choice', () => ({
  Choice: class {
    constructor(_: unknown, f: (v: string) => void) {
      picks.push(f);
    }
  },
}));
vi.mock('../../src/lib/audio-input/audio-file', () => ({
  bindAudioFile: (o: unknown) => {
    file.opts = o;
    return () => file.switched++;
  },
}));
vi.mock('../../src/lib/audio-input/recorder', () => ({
  Recorder: class {
    get on() {
      return rec.on;
    }
    get preparing() {
      return rec.preparing;
    }
    stop = stop;
    since() {
      return () => rec.used;
    }
  },
  bindRecorder: (_: unknown, u: { before: () => void }) => {
    ui.before = u.before;
  },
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
  it('同じ音源は 1 度だけ送り、送った記録を消すと送り直す', () => {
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

describe('計算に使う音源があるか', () => {
  it('試し音源は常にあり、ファイルとマイクは音を持つまで無い', () => {
    const el = fakeElement();
    vi.stubGlobal('document', { querySelector: () => el, addEventListener: () => {} });
    const rec = { x: [new Float32Array(4)], F: 8000 };
    const s = { kind: 'test', src: 'mix', f: 440, file: null, mic: null } as unknown as ListenState;
    const input = new ListenSource(s, { deck: {} as Deck, max: 10, run: () => {} });
    const worker = { postMessage: vi.fn() } as unknown as Worker;
    expect(input.has()).toBe(true);
    s.kind = 'file';
    expect(input.has()).toBe(false);
    expect(input.send(worker)).toBe(false);
    s.file = rec;
    expect(input.has()).toBe(true);
    s.kind = 'mic';
    expect(input.has()).toBe(false);
    s.mic = rec;
    expect(input.has()).toBe(true);
    expect(input.send(worker)).toBe(true);
  });
});

describe('録音の間の再生', () => {
  it('録音中とマイクの準備中は、鳴らし始めさせない', () => {
    const el = fakeElement();
    vi.stubGlobal('document', { querySelector: () => el, addEventListener: () => {} });
    const s = { kind: 'mic', src: 'mix', f: 440, file: null, mic: null } as unknown as ListenState;
    const deck = {} as Deck;
    new ListenSource(s, { deck, max: 10, run: () => {} });
    expect(deck.blocked()).toBe(false);
    rec.preparing = true;
    expect(deck.blocked()).toBe(true);
    rec.preparing = false;
    rec.on = true;
    expect(deck.blocked()).toBe(true);
    rec.on = false;
  });
});

describe('録音を始めるときの再生の予約', () => {
  it('鳴らし始めの予約中に録音を始めたら、予約を解き、結果がそろっても鳴らさない', () => {
    const el = fakeElement();
    vi.stubGlobal('document', { querySelector: () => el, addEventListener: () => {} });
    const play = vi.fn(async () => {}),
      deck = {
        playing: false,
        pauses: 0,
        play,
        ctx: () => ({ resume: async () => {} }),
        pause() {
          this.pauses++;
        },
      };
    const s = { kind: 'mic', src: 'mix', f: 440, file: null, mic: null } as unknown as ListenState;
    new ListenSource(s, { deck: deck as unknown as Deck, max: 10, run: () => {} });
    const starter = new PlayOnPick(deck as unknown as Deck);
    starter.pick({ isTrusted: true } as Event, true);
    ui.before();
    starter.ready();
    expect(play).not.toHaveBeenCalled();
  });
});

describe('ファイルの読み込みと入力の切り替え', () => {
  function open(kind: string) {
    const el = fakeElement();
    vi.stubGlobal('document', { querySelector: () => el, addEventListener: () => {} });
    const s = { kind, src: 'mix', f: 440, file: null, mic: null } as unknown as ListenState;
    picks.length = 0;
    new ListenSource(s, { deck: {} as Deck, max: 10, run: () => {} });
    return s;
  }

  it('入力を変えたら、ファイルの行の外のメッセージを合わせる', () => {
    open('test');
    const before = file.switched;
    picks[0]('file');
    expect(file.switched).toBe(before + 1);
  });
  it('読み込みを待つ間に録音を始めてマイクのままなら、ファイルへ切り替えない', () => {
    const s = open('mic');
    const held = (file.opts as { holdSwitch: () => () => boolean }).holdSwitch();
    expect(held()).toBe(false);
    rec.used = true;
    expect(held()).toBe(true);
    s.kind = 'test';
    expect(held()).toBe(false);
    rec.used = false;
  });
});
