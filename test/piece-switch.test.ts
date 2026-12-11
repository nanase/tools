/**
 * ピアノ・オルガン・ヴァイオリンのページで、曲の読み込みの間に手持ちの MIDI ファイルの曲を別のファイルの曲へ替えたとき。
 * ファイルの曲はどれも曲の欄の値が同じなので、曲の欄の値では見分けられない。ページの演奏と曲の選択（lib/music/piece-player.ts）・
 * 演奏の操作（lib/music/transport.ts）はそのまま読み込み、ファイルの曲の読み込みを試験が終わらせるまで待たせる。
 * 画面の部品・MIDI ファイルを開く画面・図・AudioContext・Worker は偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '../src/lib/music/midi-file';
import { parseSmf, type Smf } from '../src/lib/music/smf';
import type { PlayCtx as OrganCtx } from '../src/tools/organ/play';
import type { PlayCtx as PianoCtx } from '../src/tools/piano/play';
import type { SynthIn } from '../src/tools/violin/synth';
import { FakeAc, FakeWorker, stubAudio } from './helpers/fake-audio';
import { type Fake, fakeElement } from './helpers/fake-element';
import { fakeDom } from './helpers/fake-page';
import { smfBytes } from './smf-bytes';

/** 試験で開くファイル。小節の数と音の高さが、ファイルごとに違う */
const FILES = { a: { bars: 2, note: 60 }, b: { bars: 5, note: 62 }, c: { bars: 8, note: 64 } };
type Name = keyof typeof FILES;

const page = vi.hoisted(() => ({
  /** 開いているファイルと、選んでいるパート */
  smf: null as null | object,
  name: '',
  parts: [] as { id: string }[],
  choice: new Map<string, unknown>(),
  /** ファイルを開く画面がページから受け取ったもの */
  box: null as null | { defaults: (ps: unknown[]) => Map<string, unknown>; changed: () => void },
  /** ファイルの名前 → その名前の読み込みを終わらせる関数（読み込んだ回数だけ。ok が false なら失敗させる） */
  loads: new Map<string, ((ok: boolean) => void)[]>(),
}));
/** 名前のファイルの曲のデータを、試験が終わらせてから返す */
const held = <T>(name: string, data: T): Promise<T> =>
  new Promise((r, ng) => {
    page.loads.set(name, [...(page.loads.get(name) ?? []), (ok) => (ok ? r(data) : ng(new Error(name)))]);
  });

vi.mock('../src/lib/music/midi-file-box', () => ({
  NO_PART: 'パートを選んでください',
  MidiFileBox: class {
    shift = 0;
    constructor(
      private readonly sel: { value: string },
      o: NonNullable<typeof page.box>,
    ) {
      page.box = o;
    }
    get smf() {
      return page.smf;
    }
    get name() {
      return page.name;
    }
    get choice() {
      return page.choice;
    }
    active() {
      return this.sel.value === 'file' && !!page.smf;
    }
    selected() {
      return page.parts;
    }
  },
}));
vi.mock('../src/tools/piano/file', async (orig) => {
  const m = await orig<typeof import('../src/tools/piano/file')>();
  return {
    ...m,
    fileSong: (...a: Parameters<typeof m.fileSong>) => {
      const s = m.fileSong(...a);
      return { ...s, piece: { ...s.piece, load: () => held(s.piece.name, s.data) } };
    },
  };
});
vi.mock('../src/tools/organ/file', async (orig) => {
  const m = await orig<typeof import('../src/tools/organ/file')>();
  return {
    ...m,
    fileSong: (...a: Parameters<typeof m.fileSong>) => {
      const s = m.fileSong(...a);
      return { ...s, piece: { ...s.piece, load: () => held(s.piece.name, s.data) } };
    },
  };
});
/* ヴァイオリンはファイルの曲の作ってあるデータを使うので、データのほうを待たせる */
vi.mock('../src/tools/violin/file', async (orig) => {
  const m = await orig<typeof import('../src/tools/violin/file')>();
  return {
    ...m,
    fileSong: (...a: Parameters<typeof m.fileSong>) => {
      const s = m.fileSong(...a);
      return { ...s, data: held(s.piece.name, s.data) };
    },
  };
});
vi.mock('../src/lib/music/auto-pause', async (orig) => ({ ...(await orig<object>()), autoPause: () => undefined }));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/audio/room-panel', () => ({ bindRoom: () => () => undefined }));
vi.mock('../src/lib/ui/scope-input', () => ({ bindWindowCursor: () => undefined }));
vi.mock('../src/lib/acoustics/wave-view', () => ({
  WaveView: class {
    box = { open: false, addEventListener: () => undefined };
    show(): void {}
    set(): void {}
  },
}));
vi.mock('../src/lib/music/midi', async (orig) => ({ ...(await orig<object>()), MidiBox: class {} }));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    constructor(defs: { k: string; v: number }[], f: (v: Record<string, number>) => void) {
      const v = Object.fromEntries(defs.map((d) => [d.k, d.v]));
      this.get = (k: string) => v[k];
      f(v);
    }
    get: (k: string) => number;
  },
}));
vi.mock('../src/lib/ui/choice', () => ({
  choice: (name: string) => {
    const first: Record<string, string> = { view: 'top', nv: 'slow', dir: '1', lv: '3', expr: 'plain' };
    return { value: first[name] ?? '1', set: () => undefined };
  },
}));
vi.mock('../src/tools/violin/figure', () => ({
  ViolinFigure: class {
    setMode(): void {}
    setExag(): void {}
    setSlow(): void {}
    draw(): void {}
  },
}));

/** 1 小節に 1 音の、4 拍子の SMF */
const smfOf = ({ bars, note }: (typeof FILES)[Name]): Smf =>
  parseSmf(
    smfBytes(0, 480, [
      [
        [0, 0xff, 0x58, 4, 4, 2, 24, 8],
        ...Array.from({ length: bars }, () => [
          [0, 0x90, note, 80],
          [1920, 0x80, note, 0],
        ]).flat(),
      ],
    ]),
  );
/** 弾いた音の高さから、ファイルの名前を引く */
const nameOf = (note: number) => Object.entries(FILES).find(([, f]) => f.note === note)?.[0] ?? String(note);

const FAILED = '曲を読み込めませんでした';
/** たまった処理を済ませる */
const wait = () => vi.advanceTimersByTimeAsync(0);

/** ページの要素・音・DOM の代わりを置く。hold を呼ぶと、返す関数を呼ぶまで音の準備が終わらない */
function stubPage() {
  const dom = fakeDom(),
    el = (s: string): Fake => dom.$(s),
    fakes = stubAudio();
  vi.doMock('../src/lib/ui/dom', () => ({
    ...dom,
    setText: (s: string, v: string) => {
      el(s).textContent = v;
    },
    setHtml: (s: string, v: string) => {
      el(s).innerHTML = v;
    },
  }));
  let gate = Promise.resolve();
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAc {
      override readonly audioWorklet = { addModule: () => gate };
    },
  );
  /* client.ts は synth.ts から定数を読むので、Worker の側の self も要る */
  vi.stubGlobal('self', {});
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('location', { pathname: '/tools/x/' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
    },
  );
  el('#tp-tk').querySelectorAll = () => [fakeElement(), fakeElement()];
  const hold = () => {
    let release = () => {};
    gate = new Promise((r) => {
      release = r;
    });
    return release;
  };
  return { el, hold, workers: fakes.workers };
}

/** ページを開く。played は、弾き始めた曲のファイルの名前（弾いた順） */
type Open = () => Promise<ReturnType<typeof stubPage> & { played: () => string[] }>;

const openPiano: Open = async () => {
  const p = stubPage(),
    notes: number[] = [],
    { pieceOf } = await import('../src/tools/piano/score'),
    { PianoAudio } = await import('../src/lib/acoustics/piano/audio'),
    { createPlay } = await import('../src/tools/piano/play'),
    value = (v: string) => ({ value: v }),
    none = () => undefined;
  vi.spyOn(PianoAudio.prototype, 'strike').mockImplementation(async (k: number) => {
    notes.push(k);
    return {} as never;
  });
  p.el('#piece').value = pieceOf('').v;
  createPlay({
    S: { last: 60, lastV: null, held: new Set() },
    V: { vel: 2.5, tempo: 100 },
    audio: new PianoAudio(),
    keys: fakeElement(),
    nowS: () => 0,
    qv: (v: number) => v,
    ped: value('auto'),
    pv: value('auto'),
    thump: value('1'),
    livePedal: () => false,
    softOn: () => false,
    sdOf: () => 0,
    table: none,
    results: none,
    boardView: none,
    renderOut: none,
  } as unknown as PianoCtx);
  return { ...p, played: () => notes.map(nameOf) };
};

const openOrgan: Open = async () => {
  const p = stubPage(),
    notes: number[] = [],
    { pieceOf } = await import('../src/tools/organ/score'),
    { OrganAudio } = await import('../src/tools/organ/audio'),
    { createPlay } = await import('../src/tools/organ/play'),
    audio = new OrganAudio(),
    none = () => undefined;
  p.el('#piece').value = pieceOf('').v;
  createPlay({
    S: { last: { stop: '', key: 60 } },
    V: { tempo: 100 },
    audio,
    nowS: () => 0,
    on: new Set(),
    couplers: new Set(),
    held: new Map(),
    pipes: new Map(),
    openStop: none,
    keyOn: (_d: string, k: number) => notes.push(k),
    keyOff: none,
    shown: { I: '', II: '', P: '' },
    show: none,
    clearShow: none,
    setRegistration: none,
    retune: none,
    tunedFs: () => audio.fs,
    windDesc: () => ({}),
    results: none,
    renderOut: none,
  } as unknown as OrganCtx);
  return { ...p, played: () => notes.map(nameOf) };
};

const openViolin: Open = async () => {
  const p = stubPage(),
    names: string[] = [];
  vi.spyOn(FakeWorker.prototype, 'postMessage').mockImplementation((m?: SynthIn) => {
    if (m?.type === 'piece') names.push(m.piece.name);
  });
  const { PIECES } = await import('../src/tools/violin/score');
  p.el('#piece').value = PIECES[0].v;
  await import('../src/tools/violin/client');
  await vi.dynamicImportSettled();
  await wait();
  return { ...p, played: () => names };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  page.smf = null;
  page.loads.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each([
  ['ピアノ', openPiano],
  ['オルガン', openOrgan],
  ['ヴァイオリン', openViolin],
])('%sの曲の読み込みの間に、別のファイルの曲へ替えたとき', (_, openPage) => {
  async function start() {
    const p = await openPage();
    return {
      ...p,
      /** MIDI ファイルを開く（曲の欄は 'file' になる） */
      open: async (name: Name) => {
        const smf = smfOf(FILES[name]),
          parts = partsOf(smf);
        page.smf = smf;
        page.name = name;
        page.parts = parts;
        page.choice = page.box?.defaults(parts) ?? new Map();
        p.el('#piece').value = 'file';
        p.el('#piece').fire('change', { isTrusted: false });
        await wait();
      },
      /** 名前のファイルの読み込みを終わらせる */
      load: async (name: Name) => {
        for (const end of page.loads.get(name) ?? []) end(true);
        await wait();
      },
      /** 名前のファイルの読み込みを失敗させる */
      fail: async (name: Name) => {
        for (const end of page.loads.get(name) ?? []) end(false);
        await wait();
      },
      /** 演奏の位置の欄の小節の数（曲を読み込んでいなければ –） */
      bars: () => p.el('#tp-bars').textContent,
      click: async () => {
        p.el('#tp-pp').fire('click');
        await wait();
      },
    };
  }

  it('替える前の読み込みが先に終わっても、替える前の曲の小節は出さない', async () => {
    const p = await start();
    await p.open('a');
    await p.open('b');
    await p.load('a');
    expect(p.bars()).toBe('–');
    await p.load('b');
    expect(p.bars()).toBe('5');
  });

  it('替える前の読み込みが後に終わっても、替えた曲の小節を残す', async () => {
    const p = await start();
    await p.open('a');
    await p.open('b');
    await p.load('b');
    await p.load('a');
    expect(p.bars()).toBe('5');
  });

  it('替える前の読み込みが失敗しても、替えた曲には知らせない', async () => {
    const p = await start();
    await p.open('a');
    await p.open('b');
    await p.fail('a');
    expect(p.el('#snd-msg').textContent).not.toBe(FAILED);
    await p.load('b');
    expect(p.bars()).toBe('5');
  });

  it('弾き始めの読み込みの間に替えたら、替える前の曲は弾かない', async () => {
    const p = await start();
    await p.open('a');
    await p.load('a');
    /* 音の準備を待つ間に b へ替えると、弾き始めは b を読み込む */
    const release = p.hold();
    await p.click();
    await p.open('b');
    release();
    await wait();
    await p.open('c');
    await p.load('b');
    expect(p.played()).toEqual([]);
  });

  it('弾き始めの読み込みの間に替えたら、替える前の曲の失敗は知らせない', async () => {
    const p = await start();
    await p.open('a');
    await p.load('a');
    const release = p.hold();
    await p.click();
    await p.open('b');
    release();
    await wait();
    await p.open('c');
    await p.fail('b');
    expect(p.el('#snd-msg').textContent).not.toBe(FAILED);
  });

  it('替えなければ、読み込んだ曲を弾く', async () => {
    const p = await start();
    await p.open('a');
    await p.load('a');
    expect(p.bars()).toBe('2');
    await p.click();
    expect(p.played()).toContain('a');
  });
});
