import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* 画面の部品は代わりに置き換える。音の入力（capture.ts の AudioIn）は本物を、偽の AudioContext で動かす */
vi.mock('../../src/lib/ui/choice', () => ({
  Choice: class {
    set() {}
  },
}));
/** 行のメッセージ（ParamGroup.note）に最後に出した文 */
const notes = vi.hoisted(() => new Map<string, string>());
vi.mock('../../src/lib/ui/param', () => ({
  ParamGroup: class {
    note(k: string, text: string) {
      notes.set(k, text);
    }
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
    attr: {} as Record<string, string>,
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
    setAttribute(k: string, v: string) {
      el.attr[k] = v;
    },
    querySelector: () => fakeEl(),
  };
  return el;
}

/** 復号を頼まれた順の記録。テストが好きな順に終わらせる */
let decodes: { ok: (sec: number) => void; fail: () => void }[] = [];
/** 鳴らし始めた音の長さ [s] */
let played: number[] = [];

/** マイクの許可を求めた順の記録。テストが allow で許可を返す */
let asks: { allow: () => void; deny: (name: string) => void; stopped: number }[] = [];
/** 表示かモニタへつないだマイクの数 */
let micLinks = 0;

class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 48000;
  destination = {};
  resume = async () => {};
  createMediaStreamSource = () => ({
    connect: () => {
      micLinks++;
    },
    disconnect() {},
  });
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
  /* capture.ts はコンストラクタを読み込みのときに記録するので、先に差し替える */
  vi.stubGlobal('AudioContext', ctor);
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: () =>
        new Promise((ok, ng) => {
          const track = { stop: () => ask.stopped++, getSettings: () => ({ channelCount: 1 }) };
          const ask = {
            stopped: 0,
            allow: () => ok({ getTracks: () => [track], getAudioTracks: () => [track] }),
            deny: (name: string) => ng(Object.assign(new Error(name), { name })),
          };
          asks.push(ask);
        }),
    },
  });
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
  /** マイクの開始を押す（許可の応答は allow で返す） */
  const startMic = async () => {
    void a.toggle();
    await flush();
  };
  const allow = async (i = 0) => {
    asks[i].allow();
    await flush();
  };
  const deny = async (name: string, i = 0) => {
    asks[i].deny(name);
    await flush();
  };
  return { a, el, pick, end, startMic, allow, deny, msg, er: () => msg.classList.contains('er') };
}

beforeEach(() => {
  decodes = [];
  played = [];
  asks = [];
  micLinks = 0;
  notes.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('入力のパネルのファイルのメッセージ', () => {
  it('読めなかったあとに次のファイルを選ぶと、読み込み中のメッセージに er を残さない', async () => {
    const { pick, end, msg, er } = await setup();
    await pick('bad.wav');
    await end(0);
    expect(er()).toBe(true);
    await pick('next.wav');
    expect(msg.textContent).toBe('読み込み中…');
    expect(er()).toBe(false);
  });

  it('読み込み中に入力元を切り替えても、読み込み中のメッセージを残す', async () => {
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
    expect(msg.textContent).toBe('この環境では音声を扱えません。');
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

  it('古いほうが後で失敗しても、メッセージを上書きしない', async () => {
    const { pick, end, msg, er } = await setup();
    await pick('old.wav');
    await pick('new.wav');
    await end(1, 5);
    await end(0);
    expect(msg.textContent).toMatch(/^new\.wav /);
    expect(er()).toBe(false);
  });
});

/** 作ろうとすると例外を投げる AudioContext */
class NoContext {
  constructor() {
    throw Object.assign(new Error('none'), { name: 'NotSupportedError' });
  }
}

describe('マイクの準備の失敗', () => {
  it('AudioContext を作れなければ、取ったマイクを手放して理由を知らせる', async () => {
    const { a, el, startMic, allow } = await setup(NoContext);
    await startMic();
    await allow();
    expect(asks[0].stopped).toBe(1);
    expect(el('#in-msg').textContent).toBe('マイクを使えませんでした（NotSupportedError）。');
    expect(el('#runBtn').attr['aria-pressed']).toBe('false');
    expect(a.micOn).toBe(false);
  });

  it('マイクをつなぐところで失敗しても、取ったマイクを手放して理由を知らせる', async () => {
    const { a, el, startMic, allow } = await setup(
      class extends FakeAudioContext {
        override createMediaStreamSource = () => {
          throw Object.assign(new Error('rate'), { name: 'NotSupportedError' });
        };
      },
    );
    await startMic();
    await allow();
    expect(asks[0].stopped).toBe(1);
    expect(el('#in-msg').textContent).toBe('マイクを使えませんでした（NotSupportedError）。');
    expect(a.run).toBe(false);
  });

  it('AudioContext を作れなくても、モニタのボタンの表示を合わせ、鳴らせないことを知らせる', async () => {
    const { a, el } = await setup(NoContext);
    a.setSrc('test');
    await a.setMon(true);
    expect(el('#monBtn').attr['aria-pressed']).toBe('true');
    expect(notes.get('vol')).toBe('この環境ではテスト信号を鳴らせません。');
  });

  it('マイクの失敗のメッセージは、入力元を切り替えて戻ると消える', async () => {
    const { a, el, startMic, allow } = await setup(NoContext);
    await startMic();
    await allow();
    expect(el('#in-msg').textContent).toBe('マイクを使えませんでした（NotSupportedError）。');
    a.setSrc('test');
    a.setSrc('mic');
    expect(el('#in-msg').textContent).toBe('');
  });

  it('マイクを使えない環境のメッセージも、入力元を切り替えて戻ると消える', async () => {
    const { a, el, startMic } = await setup();
    vi.stubGlobal('navigator', {});
    await startMic();
    expect(el('#in-msg').textContent).toBe('この環境ではマイクを使えません。');
    a.setSrc('file');
    a.setSrc('mic');
    expect(el('#in-msg').textContent).toBe('');
  });

  it('準備をやめたあとに許可が下りなくても、メッセージを出さない', async () => {
    const { a, el, startMic, deny } = await setup();
    await startMic();
    await startMic();
    await deny('NotAllowedError');
    expect(el('#in-msg').textContent).toBe('');
    expect(a.micOn).toBe(false);
  });
});

describe('マイクの準備中の操作と古いメッセージ', () => {
  it('準備中にもう一度押すと、準備をやめて、許可が下りたマイクを手放す', async () => {
    const { a, el, startMic, allow } = await setup();
    await startMic();
    expect(el('#in-msg').textContent).toBe('マイクを準備中…');
    await startMic();
    expect(asks).toHaveLength(1);
    expect(el('#in-msg').textContent).toBe('');
    await allow();
    expect(asks[0].stopped).toBe(1);
    expect(a.micOn).toBe(false);
    expect(a.run).toBe(false);
    expect(el('#runBtn').attr['aria-pressed']).toBe('false');
  });

  it('準備をやめたあとは、もう一度押すと準備し直す', async () => {
    const { a, startMic, allow } = await setup();
    await startMic();
    await startMic();
    await startMic();
    expect(asks).toHaveLength(2);
    await allow(0);
    await allow(1);
    expect(asks[0].stopped).toBe(1);
    expect(asks[1].stopped).toBe(0);
    expect(a.micOn).toBe(true);
  });

  it('準備中に別の入力元へ移ってマイクへ戻っても、押していないマイクは始めない', async () => {
    const { a, el, startMic, allow } = await setup();
    await startMic();
    a.setSrc('test');
    a.setSrc('mic');
    expect(el('#in-msg').textContent).toBe('');
    await allow();
    expect(asks[0].stopped).toBe(1);
    expect(a.micOn).toBe(false);
    expect(a.run).toBe(false);
    expect(micLinks).toBe(0);
    expect(el('#in-msg').textContent).toBe('');
  });

  it('前の準備の結果は、戻ってからもう一度押して始めた準備のメッセージを消さない', async () => {
    const { a, el, startMic, allow } = await setup();
    await startMic();
    a.setSrc('test');
    a.setSrc('mic');
    await startMic();
    expect(asks).toHaveLength(2);
    await allow(0);
    expect(asks[0].stopped).toBe(1);
    expect(el('#in-msg').textContent).toBe('マイクを準備中…');
    await allow(1);
    expect(a.micOn).toBe(true);
    expect(asks[1].stopped).toBe(0);
    expect(el('#in-msg').textContent).toBe('');
  });
});

describe('ファイルの読み込みとマイクの重なり', () => {
  it('読み終わっても、マイクのままにして読んだ音を持つ', async () => {
    const { a, pick, end, startMic, allow, msg } = await setup();
    await pick('a.wav');
    await startMic();
    await allow();
    await end(0, 2);
    expect(a.src).toBe('mic');
    expect(a.micOn).toBe(true);
    expect(asks[0].stopped).toBe(0);
    expect(a.playing).toBe(false);
    expect(played).toEqual([]);
    expect(a.file).toBe('a.wav');
    expect(msg.textContent).toMatch(/^a\.wav · 0:02 /);
  });

  it('マイクの許可を待つ間に読み終わっても、許可の後にマイクを使い始める', async () => {
    const { a, pick, end, startMic, allow } = await setup();
    await pick('a.wav');
    await startMic();
    await end(0, 2);
    await allow();
    expect(a.src).toBe('mic');
    expect(a.micOn).toBe(true);
    expect(played).toEqual([]);
  });

  it('マイクを使った後に別の入力元へ移っていたら、今までどおりファイルへ切り替える', async () => {
    const { a, pick, end, startMic, allow } = await setup();
    await pick('a.wav');
    await startMic();
    await allow();
    a.setSrc('test');
    await end(0, 2);
    expect(a.src).toBe('file');
    expect(played).toEqual([2]);
  });

  it('マイクを使っている間に渡したファイルは、読み終わると切り替える', async () => {
    const { a, pick, end, startMic, allow } = await setup();
    await startMic();
    await allow();
    await pick('a.wav');
    await end(0, 2);
    expect(a.src).toBe('file');
    expect(asks[0].stopped).toBe(1);
    expect(played).toEqual([2]);
  });

  it('マイクの再開を待つ間にファイルへ変わったら、マイクをつながずに手放す', async () => {
    /** 再開の応答をためて、テストが返す */
    let hold = false;
    const waiting: (() => void)[] = [];
    const { a, pick, end, startMic, allow } = await setup(
      class extends FakeAudioContext {
        override resume = () => (hold ? new Promise<void>((ok) => waiting.push(ok)) : Promise.resolve());
      },
    );
    await pick('a.wav');
    await end(0, 2);
    a.setSrc('mic');
    await startMic();
    hold = true;
    await allow();
    hold = false;
    a.setSrc('file');
    for (const ok of waiting) ok();
    await flush();
    expect(micLinks).toBe(0);
    expect(asks[0].stopped).toBe(1);
    expect(a.micOn).toBe(false);
  });

  it('準備をやめたあとにファイルを読み終えたら、マイクのままにせずファイルへ切り替える', async () => {
    const { a, pick, end, startMic, allow } = await setup();
    await pick('a.wav');
    await startMic();
    await startMic();
    await allow();
    await end(0, 2);
    expect(a.src).toBe('file');
    expect(played).toEqual([2]);
  });

  it('マイクを使えない環境で押しても、後に読み終えたファイルはマイクのままにせずファイルへ切り替える', async () => {
    const { a, el, pick, end, startMic } = await setup();
    vi.stubGlobal('navigator', {});
    await pick('a.wav');
    await startMic();
    expect(el('#in-msg').textContent).toBe('この環境ではマイクを使えません。');
    await end(0, 2);
    expect(a.src).toBe('file');
    expect(played).toEqual([2]);
  });

  it('準備中にファイルを読み終えて切り替わったら、準備を捨ててメッセージを消す', async () => {
    const { a, el, pick, end, startMic, allow } = await setup();
    await startMic();
    a.setSrc('test');
    await pick('a.wav');
    await end(0, 2);
    expect(a.src).toBe('file');
    await allow();
    expect(asks[0].stopped).toBe(1);
    expect(a.micOn).toBe(false);
    a.setSrc('mic');
    expect(el('#in-msg').textContent).toBe('');
  });
});

describe('一度も操作していないページへ渡したファイル', () => {
  /** 操作がないうちは resume が終わらない AudioContext */
  class Asleep extends FakeAudioContext {
    override state = 'suspended';
    override resume = () => (touched ? this.wake() : new Promise<void>(() => {}));
    private async wake() {
      this.state = 'running';
    }
  }
  let touched = false;
  beforeEach(() => {
    touched = false;
  });
  /** 復号を終わらせ、resume の終わりを待つ時間が過ぎるまで時計を進める */
  const decodeAndWait = async () => {
    vi.useFakeTimers();
    decodes[0].ok(2);
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
  };

  it('読み込み中のまま止まらず、再生せずに待つ。再生を押すと鳴らす', async () => {
    const { a, el, pick, msg } = await setup(Asleep);
    await pick('a.wav');
    await decodeAndWait();
    expect(msg.textContent).toMatch(/^a\.wav · 0:02 /);
    expect(a.src).toBe('file');
    expect(a.run).toBe(false);
    expect(played).toEqual([]);
    expect(el('#runBtn').attr['aria-pressed']).toBe('false');
    touched = true;
    await a.toggle();
    expect(played).toEqual([2]);
    expect(a.playing).toBe(true);
  });

  it('再開を待つ間に再生を押し直しても、二重に鳴らさない', async () => {
    const { a, pick } = await setup(Asleep);
    await pick('a.wav');
    await decodeAndWait();
    touched = true;
    await Promise.all([a.toggle(), a.toggle()]);
    expect(played).toEqual([2]);
  });

  it('再開を待つ間に入力元を変えたら、鳴らさない', async () => {
    const { a, pick } = await setup(Asleep);
    await pick('a.wav');
    await decodeAndWait();
    touched = true;
    const pressed = a.toggle();
    a.setSrc('mic');
    await pressed;
    expect(played).toEqual([]);
    expect(a.playing).toBe(false);
  });
});

describe('ファイル以外の入力元で渡したファイルのメッセージ', () => {
  it('読み込み中と失敗を、入力元の欄の外に出す', async () => {
    const { a, el, pick, end } = await setup();
    const note = el('#in-fileAway');
    a.setSrc('test');
    await pick('bad.wav');
    expect(note.textContent).toBe('ファイルを読み込み中…');
    expect(note.classList.contains('er')).toBe(false);
    await end(0);
    expect(note.textContent).toBe(
      'このファイルを読み込めませんでした。WAV・MP3・FLAC などの音声ファイルを選んでください。',
    );
    expect(note.classList.contains('er')).toBe(true);
    a.setSrc('mic');
    expect(note.textContent).toBe('');
  });

  it('AudioContext を作れない環境でも、その旨を出す', async () => {
    const { el, pick } = await setup(NoContext);
    await pick('a.wav');
    expect(el('#in-fileAway').textContent).toBe('この環境では音声を扱えません。');
    expect(el('#in-fileAway').classList.contains('er')).toBe(true);
  });

  it('ファイルの入力元で見た失敗は、切り替えた先へ持ち越さない', async () => {
    const { a, el, pick, end } = await setup();
    a.setSrc('file');
    await pick('bad.wav');
    expect(el('#in-fileAway').textContent).toBe('');
    await end(0);
    a.setSrc('test');
    expect(el('#in-fileAway').textContent).toBe('');
  });
});
