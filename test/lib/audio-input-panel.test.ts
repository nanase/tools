import { afterEach, describe, expect, it, vi } from 'vitest';

/* 画面の部品と音の入力は代わりに置き換え、ファイルの知らせ（#m-file）だけを見る */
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
vi.mock('../../src/lib/audio-input/capture', () => ({
  NB: 0,
  /* 1 回目の読み込みは失敗し、2 回目からは読み込み中のまま終わらない */
  AudioIn: class {
    src = 'file';
    test = { wave: 'sine' };
    fileMsg = '';
    micMsg = '';
    buf = null;
    onChange = () => {};
    private opened = 0;
    open() {
      if (this.opened++) return new Promise<void>(() => {});
      this.fileMsg = '読めなかった';
      this.onChange();
      return Promise.resolve();
    }
  },
}));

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('入力の枠のファイルの知らせ', () => {
  it('読めなかったあとに次のファイルを選ぶと、読み込み中の知らせに er を残さない', async () => {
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
    const { initInput } = await import('../../src/lib/audio-input/input');
    initInput();
    const pick = (name: string) => {
      el('#fileIn').files = [{ name } as File];
      el('#fileIn').on.change({});
    };
    pick('bad.wav');
    expect(el('#m-file').classList.contains('er')).toBe(true);
    pick('next.wav');
    expect(el('#m-file').textContent).toBe('読み込み中…');
    expect(el('#m-file').classList.contains('er')).toBe(false);
  });
});
