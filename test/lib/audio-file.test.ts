import { describe, expect, it } from 'vitest';
import { type AudioFileOpts, bindAudioFile } from '../../src/lib/audio-input/audio-file';

type Handler = (e: unknown) => void;

/** イベントの受け口と、クラス・文字列を持つ要素の代わり */
function fakeEl() {
  const on: Record<string, Handler> = {};
  const cls = new Set<string>();
  return {
    on,
    cls,
    textContent: '',
    value: 'x',
    files: undefined as File[] | undefined,
    clicks: 0,
    click() {
      this.clicks++;
    },
    addEventListener: (t: string, f: Handler) => {
      on[t] = f;
    },
    contains: (n: unknown) => n === 'inside',
    classList: {
      add: (c: string) => cls.add(c),
      remove: (c: string) => cls.delete(c),
      toggle: (c: string, on: boolean) => {
        if (on) cls.add(c);
        else cls.delete(c);
      },
    },
  };
}

/** 長さと標本化周波数だけを持つ、復号した音の代わり */
const buf = (length: number, sampleRate: number) => ({ length, sampleRate, duration: length / sampleRate });
const file = (name: string) => ({ name, arrayBuffer: async () => new ArrayBuffer(1) }) as unknown as File;
const flush = () => new Promise<void>((r) => setTimeout(r));

function setup(over: Partial<AudioFileOpts> & { decode?: () => Promise<unknown> } = {}) {
  const input = fakeEl(),
    button = fakeEl(),
    drop = fakeEl(),
    msg = fakeEl(),
    taken: [unknown, number][] = [];
  let loaded = 0;
  const { decode, ...rest } = over;
  const syncAway = bindAudioFile({
    input: input as unknown as HTMLInputElement,
    button: button as unknown as Element,
    drop: drop as unknown as HTMLElement,
    msg: msg as unknown as Element,
    max: 10,
    context: () => ({ decodeAudioData: decode ?? (async () => buf(48000, 48000)) }) as unknown as BaseAudioContext,
    take: (b, n) => taken.push([b, n]),
    onLoad: () => loaded++,
    ...rest,
  });
  const pick = async (f: File | undefined) => {
    input.files = f ? [f] : undefined;
    input.on.change?.({});
    await flush();
  };
  return { input, button, drop, msg, taken, pick, syncAway, loaded: () => loaded };
}

describe('音声ファイルの読み込み', () => {
  it('ボタンで選ぶ画面を開く', () => {
    const { button, input } = setup();
    button.on.click({});
    expect(input.clicks).toBe(1);
  });
  it('読めたら取り出し、名前と長さを知らせる。選び直せるよう入力を空にする', async () => {
    const { pick, msg, taken, input, loaded } = setup();
    await pick(file('a.wav'));
    expect(taken.map((t) => t[1])).toEqual([48000]);
    expect(msg.textContent).toBe('a.wav・1.0 秒');
    expect(msg.cls.has('er')).toBe(false);
    expect(loaded()).toBe(1);
    expect(input.value).toBe('');
  });
  it('上限より長ければ先頭だけを使う。区切りは変えられる', async () => {
    const { pick, msg, taken } = setup({ decode: async () => buf(44100 * 12, 44100), sep: ' · ' });
    await pick(file('b.mp3'));
    expect(taken[0][1]).toBe(441000);
    expect(msg.textContent).toBe('b.mp3 · 先頭 10 秒');
  });
  it('読めなかったら知らせ、取り出さず、読み込めたあとの動きも呼ばない', async () => {
    const { pick, msg, taken, loaded } = setup({
      decode: async () => {
        throw new Error('bad');
      },
    });
    await pick(file('c.wav'));
    expect(msg.textContent).toBe(
      'このファイルを読み込めませんでした。WAV・MP3・FLAC などの音声ファイルを選んでください。',
    );
    expect(msg.cls.has('er')).toBe(true);
    expect(taken).toEqual([]);
    expect(loaded()).toBe(0);
  });
  it('読めなかったあとに次のファイルを選ぶと、読み込み中のメッセージに er を残さない', async () => {
    let calls = 0;
    const { pick, msg } = setup({
      /* 1 回目は失敗し、2 回目は読み込み中のまま終わらない */
      decode: () => (calls++ ? new Promise(() => {}) : Promise.reject(new Error('bad'))),
    });
    await pick(file('bad.wav'));
    expect(msg.cls.has('er')).toBe(true);
    await pick(file('next.wav'));
    expect(msg.textContent).toBe('読み込み中…');
    expect(msg.cls.has('er')).toBe(false);
  });
  it('取り出しで例外が出ても、読めなかったものとする', async () => {
    const { pick, msg, loaded } = setup({
      take: () => {
        throw new Error('bad');
      },
    });
    await pick(file('d.wav'));
    expect(msg.cls.has('er')).toBe(true);
    expect(loaded()).toBe(0);
  });
  it('AudioContext が無い・作れない環境では、その旨を知らせる', async () => {
    for (const context of [
      () => null,
      () => {
        throw new Error('none');
      },
    ]) {
      const { pick, msg, taken } = setup({ context });
      await pick(file('e.wav'));
      expect(msg.textContent).toBe('この環境では音声を扱えません。');
      expect(msg.cls.has('er')).toBe(true);
      expect(taken).toEqual([]);
    }
  });
  it('ファイルが無ければ何もしない', async () => {
    const { pick, msg } = setup();
    await pick(undefined);
    expect(msg.textContent).toBe('');
  });
});

describe('続けて 2 つのファイルを渡したとき', () => {
  /** 復号を頼まれた順に記録し、テストが好きな順に終わらせる */
  function pending() {
    const jobs: { ok: (b: unknown) => void; ng: (e: Error) => void }[] = [];
    const s = setup({ decode: () => new Promise((ok, ng) => jobs.push({ ok, ng })) });
    return { ...s, jobs };
  }

  it('古いほうが後で読めても、取り出さず、メッセージも上書きしない', async () => {
    const { pick, msg, taken, loaded, jobs } = pending();
    await pick(file('old.wav'));
    await pick(file('new.wav'));
    jobs[1].ok(buf(48000 * 5, 48000));
    await flush();
    jobs[0].ok(buf(48000 * 2, 48000));
    await flush();
    expect(taken.map((t) => t[1])).toEqual([48000 * 5]);
    expect(loaded()).toBe(1);
    expect(msg.textContent).toBe('new.wav・5.0 秒');
  });
  it('古いほうが先に読めても取り出さず、読み込み中のまま最後のファイルを待つ', async () => {
    const { pick, msg, taken, loaded, jobs } = pending();
    await pick(file('old.wav'));
    await pick(file('new.wav'));
    jobs[0].ok(buf(48000, 48000));
    await flush();
    expect(msg.textContent).toBe('読み込み中…');
    expect(taken).toEqual([]);
    expect(loaded()).toBe(0);
  });
  it('古いほうが後で失敗しても、メッセージを上書きしない', async () => {
    const { pick, msg, jobs } = pending();
    await pick(file('old.wav'));
    await pick(file('new.wav'));
    jobs[1].ok(buf(48000, 48000));
    await flush();
    jobs[0].ng(new Error('bad'));
    await flush();
    expect(msg.textContent).toBe('new.wav・1.0 秒');
    expect(msg.cls.has('er')).toBe(false);
  });
});

describe('音声ファイルをパネルへ落とす', () => {
  const event = (over: object = {}) => ({ preventDefault() {}, relatedTarget: null, ...over });
  it('上にあるあいだ drop クラスを付け、外へ出たら外す', () => {
    const { drop } = setup();
    drop.on.dragover(event());
    expect(drop.cls.has('drop')).toBe(true);
    drop.on.dragleave(event({ relatedTarget: 'inside' }));
    expect(drop.cls.has('drop')).toBe(true);
    drop.on.dragleave(event({ relatedTarget: 'outside' }));
    expect(drop.cls.has('drop')).toBe(false);
  });
  it('落としたファイルを読み込む', async () => {
    const { drop, taken, msg } = setup();
    drop.on.dragover(event());
    drop.on.drop(event({ dataTransfer: { files: [file('f.wav')] } }));
    expect(drop.cls.has('drop')).toBe(false);
    await flush();
    expect(taken).toHaveLength(1);
    expect(msg.textContent).toBe('f.wav・1.0 秒');
  });
});

describe('ファイルの行を出していないとき', () => {
  /** 行の外のメッセージと、行を出しているかを持たせる */
  function away(decode?: () => Promise<unknown>) {
    const note = fakeEl(),
      row = { shown: false };
    const s = setup({ decode, away: { msg: note as unknown as Element, shown: () => row.shown } });
    return { ...s, note, row };
  }

  it('読み込み中と失敗を、行の外にも出す', async () => {
    let fail = () => {};
    const { pick, note } = away(
      () =>
        new Promise((_, ng) => {
          fail = () => ng(new Error('bad'));
        }),
    );
    await pick(file('a.wav'));
    expect(note.textContent).toBe('ファイルを読み込み中…');
    expect(note.cls.has('er')).toBe(false);
    fail();
    await flush();
    expect(note.textContent).toBe(
      'このファイルを読み込めませんでした。WAV・MP3・FLAC などの音声ファイルを選んでください。',
    );
    expect(note.cls.has('er')).toBe(true);
  });
  it('読めたら、行の外のメッセージを消す', async () => {
    const { pick, note } = away();
    await pick(file('a.wav'));
    expect(note.textContent).toBe('');
  });
  it('行を出す入力へ変えると外のメッセージを消し、戻っても出し直さない', async () => {
    const { pick, note, row, syncAway } = away(async () => {
      throw new Error('bad');
    });
    await pick(file('a.wav'));
    row.shown = true;
    syncAway();
    expect(note.textContent).toBe('');
    row.shown = false;
    syncAway();
    expect(note.textContent).toBe('');
  });
  it('読み込み中に行を出さない入力へ変えると、外に読み込み中を出す', async () => {
    const { pick, note, row, syncAway } = away(() => new Promise(() => {}));
    row.shown = true;
    await pick(file('a.wav'));
    expect(note.textContent).toBe('');
    row.shown = false;
    syncAway();
    expect(note.textContent).toBe('ファイルを読み込み中…');
  });
});

describe('読み込みを待つ間に、ほかの入力を使い始めたとき', () => {
  it('取り出すが、読み込めたあとの動きは呼ばない', async () => {
    let used = false;
    const { pick, taken, loaded } = setup({
      decode: async () => {
        used = true;
        return buf(48000, 48000);
      },
      holdSwitch: () => () => used,
    });
    await pick(file('a.wav'));
    expect(taken).toHaveLength(1);
    expect(loaded()).toBe(0);
  });
});
