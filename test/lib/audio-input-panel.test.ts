import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* 画面の部品は代わりに置き換える。音の入力（capture.ts の AudioIn）は本物を、偽の AudioContext で動かす */
vi.mock('../../src/lib/ui/choice', () => ({
  Choice: class {
    set() {}
  },
}));
vi.mock('../../src/lib/ui/param', () => ({
  ParamGroup: class {
    note() {}
  },
}));
vi.mock('../../src/lib/ui/store', () => ({ forget() {}, store() {}, stored: () => undefined }));

type Handler = (e: unknown) => void;

/** イベントの受け口と、クラス・文字列を持つ要素の代わり */
function fakeEl() {
  const on: Record<string, Handler> = {};
  const el = {
    on,
    className: '',
    textContent: '',
    value: '',
    files: undefined as File[] | undefined,
    dataset: {} as Record<string, string>,
    lastChild: null,
    classList: {
      contains: (c: string) => el.className.split(' ').includes(c),
      add: (c: string) => {
        if (!el.classList.contains(c)) el.className = `${el.className} ${c}`.trim();
      },
      remove: (c: string) => {
        el.className = el.className
          .split(' ')
          .filter((x) => x !== c)
          .join(' ');
      },
      toggle() {},
    },
    addEventListener: (t: string, f: Handler) => {
      on[t] = f;
    },
    setAttribute() {},
    querySelector: () => fakeEl(),
  };
  return el;
}

/** 復号を頼まれた順の控え。テストが好きな順に終わらせる */
let decodes: { ok: (sec: number) => void; fail: () => void }[] = [];
/** 鳴らし始めた音の長さ [s] */
let played: number[] = [];

class FakeAudioContext {
  currentTime = 0;
  sampleRate = 48000;
  destination = {};
  resume = async () => {};
  createChannelSplitter = () => ({ connect() {} });
  createAnalyser = () => ({ fftSize: 0 });
  createGain = () => ({ gain: { value: 0, setTargetAtTime() {} }, connect() {} });
  createBufferSource = () => {
    const n = {
      buffer: null as { duration: number } | null,
      loop: false,
      connect() {},
      disconnect() {},
      stop() {},
      start: () => played.push(n.buffer?.duration ?? 0),
    };
    return n;
  };
  decodeAudioData = () =>
    new Promise((ok, ng) => {
      decodes.push({
        ok: (sec) => ok({ duration: sec, sampleRate: 48000, numberOfChannels: 1 }),
        fail: () => ng(new Error('bad')),
      });
    });
}

const file = (name: string) => ({ name, arrayBuffer: async () => new ArrayBuffer(1) }) as unknown as File;
const flush = () => new Promise<void>((r) => setTimeout(r));

async function setup(ctor: unknown = FakeAudioContext) {
  const els = new Map<string, ReturnType<typeof fakeEl>>();
  const el = (s: string) => {
    let e = els.get(s);
    if (!e) {
      e = fakeEl();
      els.set(s, e);
    }
    return e;
  };
  vi.stubGlobal('document', { querySelector: el, getElementById: () => null });
  /* capture.ts はコンストラクタを読み込みのときに控えるので、先に差し替える */
  vi.stubGlobal('AudioContext', ctor);
  const { initInput } = await import('../../src/lib/audio-input/input');
  const { a } = initInput();
  const pick = async (name: string) => {
    el('#fileIn').files = [file(name)];
    el('#fileIn').on.change({});
    await flush();
  };
  const end = async (i: number, sec?: number) => {
    if (sec === undefined) decodes[i].fail();
    else decodes[i].ok(sec);
    await flush();
  };
  const msg = el('#m-file');
  return { a, pick, end, msg, er: () => msg.classList.contains('er') };
}

beforeEach(() => {
  decodes = [];
  played = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('入力の枠のファイルの知らせ', () => {
  it('読めなかったあとに次のファイルを選ぶと、読み込み中の知らせに er を残さない', async () => {
    const { pick, end, msg, er } = await setup();
    await pick('bad.wav');
    await end(0);
    expect(er()).toBe(true);
    await pick('next.wav');
    expect(msg.textContent).toBe('読み込み中…');
    expect(er()).toBe(false);
  });

  it('読み込み中に入力元を切り替えても、読み込み中の知らせを残す', async () => {
    const { a, pick, end, msg } = await setup();
    await pick('a.wav');
    a.setSrc('test');
    expect(msg.textContent).toBe('読み込み中…');
    a.setSrc('file');
    expect(msg.textContent).toBe('読み込み中…');
    await end(0, 2);
    expect(msg.textContent).toMatch(/^a\.wav · 0:02 /);
  });

  it('次のファイルの読み込み中は、切り替えても前のファイルの情報へ戻さない', async () => {
    const { a, pick, end, msg } = await setup();
    await pick('a.wav');
    await end(0, 2);
    await pick('b.wav');
    await a.setMon(false);
    expect(msg.textContent).toBe('読み込み中…');
  });

  it('AudioContext を作れない環境では、その旨を知らせて読み込み中を残さない', async () => {
    const { pick, msg, er } = await setup(
      class {
        constructor() {
          throw new Error('none');
        }
      },
    );
    await pick('a.wav');
    expect(msg.textContent).toBe('この環境では音声を扱えません');
    expect(er()).toBe(true);
  });
});

describe('続けて 2 つのファイルを渡したとき', () => {
  it('古いほうが後で読めても、表示と音は最後に選んだファイルのまま', async () => {
    const { a, pick, end, msg } = await setup();
    await pick('old.wav');
    await pick('new.wav');
    await end(1, 5);
    await end(0, 2);
    expect(msg.textContent).toMatch(/^new\.wav · 0:05 /);
    expect(a.file).toBe('new.wav');
    expect(played).toEqual([5]);
  });

  it('古いほうが先に読めても鳴らさず、読み込み中のまま最後のファイルを待つ', async () => {
    const { pick, end, msg } = await setup();
    await pick('old.wav');
    await pick('new.wav');
    await end(0, 2);
    expect(msg.textContent).toBe('読み込み中…');
    expect(played).toEqual([]);
    await end(1, 5);
    expect(msg.textContent).toMatch(/^new\.wav /);
    expect(played).toEqual([5]);
  });

  it('古いほうが後で失敗しても、知らせを上書きしない', async () => {
    const { pick, end, msg, er } = await setup();
    await pick('old.wav');
    await pick('new.wav');
    await end(1, 5);
    await end(0);
    expect(msg.textContent).toMatch(/^new\.wav /);
    expect(er()).toBe(false);
  });
});
