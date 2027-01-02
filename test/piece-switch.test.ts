/**
 * ピアノ・オルガン・ヴァイオリン・ギター・トランペットのページで、曲の読み込みの間に手持ちの MIDI ファイルの曲を別のファイルの曲へ替えたとき。
 * ファイルの曲はどれも曲の欄の値が同じなので、曲の欄の値では見分けられない。ページの演奏と曲の選択（lib/music/piece-player.ts）・
 * 演奏の操作（lib/music/transport.ts）はそのまま読み込み、ファイルの曲の読み込みを試験が終わらせるまで待たせる。
 * 画面の部品・MIDI ファイルを開く画面・図・AudioContext・Worker は偽物にする。
 * 同梱の曲のデータの import() が失敗したときの読み直し（lib/music/score-load.ts）も、同じ土台と FM 音源のページで確かめる
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '../src/lib/music/midi-file';
import type { PieceHead } from '../src/lib/music/piece';
import { parseSmf, type Smf } from '../src/lib/music/smf';
import type { PlayCtx as GuitarCtx } from '../src/tools/guitar/play';
import type { PlayCtx as OrganCtx } from '../src/tools/organ/play';
import type { PlayCtx as PianoCtx } from '../src/tools/piano/play';
import type { PNote } from '../src/tools/trumpet/player';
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
/** 名前のファイルの読み込み。試験が終わらせるまで待つ */
const held = (name: string): Promise<void> =>
  new Promise((r, ng) => {
    page.loads.set(name, [...(page.loads.get(name) ?? []), (ok) => (ok ? r() : ng(new Error(name)))]);
  });

vi.mock('../src/lib/music/midi-file-box', () => ({
  NO_PART: 'パートを選んでください。',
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
/*
 * ファイルの曲の読み込みを待たせる。曲が読み込み（load）を持つページはその load を、
 * 作ってあるデータを使うページ（ヴァイオリン・トランペット）はデータを待たせる
 */
vi.mock('../src/lib/music/piece-player', async (orig) => {
  const m = await orig<typeof import('../src/lib/music/piece-player')>();
  type Song = { piece: PieceHead & { load?: () => Promise<unknown> }; data?: unknown };
  return {
    PiecePlayer: class extends m.PiecePlayer<Song['piece'], Song> {
      constructor(o: ConstructorParameters<typeof m.PiecePlayer<Song['piece'], Song>>[0]) {
        super({
          ...o,
          fileSong: (...a) => {
            const s = o.fileSong(...a),
              { name, load } = s.piece;
            return load
              ? { ...s, piece: { ...s.piece, load: () => held(name).then(load) } }
              : { ...s, data: held(name).then(() => s.data) };
          },
        });
      }
    },
  };
});
vi.mock('../src/lib/music/auto-pause', async (orig) => ({ ...(await orig<object>()), autoPause: () => undefined }));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/audio/room-panel', () => ({ bindRoom: () => () => undefined }));
vi.mock('../src/lib/ui/scope-input', () => ({ bindWindowCursor: () => undefined }));
vi.mock('../src/lib/ui/theme', () => ({ onThemeChange: () => undefined, cssVars: () => () => '' }));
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
    list = (): number[] => [];
    setOff(): void {}
  },
}));
vi.mock('../src/lib/ui/choice', () => ({
  choice: (name: string) => {
    const first: Record<string, string> = { view: 'top', nv: 'slow', dir: '1', lv: '3', expr: 'plain' };
    return { value: first[name] ?? '1', set: () => undefined, setOff: () => undefined };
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
vi.mock('../src/tools/trumpet/figure', async () => {
  const { fakeElement } = await import('./helpers/fake-element');
  return {
    TrumpetFigure: class {
      constructor() {
        // biome-ignore lint/correctness/noConstructorReturn: 図は何を呼んでも通る偽の要素にする
        return fakeElement();
      }
    },
  };
});
/* ギターの撥弦の計算は、弾いた弦とフレットを見るだけなので省く */
vi.mock('../src/lib/acoustics/guitar/model', async (orig) => ({
  ...(await orig<object>()),
  pluckOf: () => ({}),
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

/** 曲の読み込みの失敗のメッセージ（トランペットは文言が違う） */
const FAILED = /曲を読み込めませんでした|曲のデータを読(?:み込)?めませんでした/;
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
  vi.stubGlobal('location', { pathname: '/x/' });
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
  return { el, hold, workers: fakes.workers, msg: '#snd-msg' };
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
  /* 偽の Worker は返事をしない。返事を待つところは、音の準備が終わったことにする */
  vi.spyOn(PianoAudio.prototype, 'settle').mockResolvedValue(false);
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

const openGuitar: Open = async () => {
  const p = stubPage(),
    notes: number[] = [],
    { pieceOf } = await import('../src/tools/guitar/score'),
    { tuningOf } = await import('../src/lib/acoustics/guitar/strings'),
    { GuitarAudio } = await import('../src/tools/guitar/audio'),
    { createPlay } = await import('../src/tools/guitar/play'),
    tuning = pieceOf('').tuning,
    open = tuningOf(tuning).notes,
    none = () => undefined;
  vi.spyOn(GuitarAudio.prototype, 'pluck').mockImplementation((m) => {
    const { si, fret } = m as unknown as { si: number; fret: number };
    notes.push(open[si] + fret);
    return 0;
  });
  p.el('#piece').value = pieceOf('').v;
  createPlay({
    S: { set: 'nylon', left: [0, 0, 0, 0, 0, 0], mute: [], last: { si: 0, fret: 0 } },
    V: { amp: 1, ang: 0, tempo: 100 },
    audio: new GuitarAudio(),
    nowS: () => 0,
    M: { G: { frets: 19, str: [] }, BD: {} },
    modes: (si: number, fret: number) => ({ si, fret }),
    posOf: () => 0,
    pluckSpec: () => ({}),
    msgOf: (_si: number, m: object) => m,
    handFrets: () => [],
    panOf: () => 0,
    slidePan: () => 0,
    retune: none,
    rebuild: none,
    neck: fakeElement(),
    tun: { value: tuning, set: none },
    nz: { value: '0' },
    vib: { value: '0' },
    PV: { get: () => 0 },
    chordRetune: none,
    releaseChord: none,
    holdFret: none,
    estimate: none,
    results: none,
    bodyView: none,
    renderOut: none,
  } as unknown as GuitarCtx);
  return { ...p, played: () => notes.map(nameOf) };
};

const openTrumpet: Open = async () => {
  const p = stubPage(),
    notes: number[] = [];
  vi.stubGlobal('window', { addEventListener: () => undefined });
  const { PIECES } = await import('../src/tools/trumpet/score'),
    { TrumpetAudio } = await import('../src/tools/trumpet/audio');
  vi.spyOn(TrumpetAudio.prototype, 'playPiece').mockImplementation((ns: PNote[]) => {
    notes.push(...ns.map((n) => n.m));
  });
  p.el('#piece').value = PIECES[0].v;
  await import('../src/tools/trumpet/client');
  await vi.dynamicImportSettled();
  await wait();
  return { ...p, played: () => notes.map(nameOf) };
};

const openFmSynth: Open = async () => {
  const p = stubPage(),
    notes: number[] = [],
    { pieceOf } = await import('../src/tools/fm-synth/score'),
    { FmAudio } = await import('../src/tools/fm-synth/audio'),
    { initPlay } = await import('../src/tools/fm-synth/play');
  vi.spyOn(FmAudio.prototype, 'on').mockImplementation((_id: number, hz: number) => {
    notes.push(Math.round(69 + 12 * Math.log2(hz / 440)));
  });
  p.el('#piece').value = pieceOf('').v;
  const { showLine } = initPlay({
    KB: { o: 4, n: 60 },
    S: { vel: 100, tr: 0 },
    audio: new FmAudio(),
    midiHeld: new Map(),
  } as unknown as Parameters<typeof initPlay>[0]);
  await showLine();
  return { ...p, msg: '#pl-msg', played: () => notes.map(nameOf) };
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

/** ページを開いて、ファイルの曲と演奏の操作を試験から起こす手段を付ける */
async function startPage(openPage: Open) {
  const p = await openPage();
  return {
    ...p,
    /** MIDI ファイルを開く（曲の欄は 'file' になる）。trusted なら、利用者が選んだことにする */
    open: async (name: Name, trusted = false) => {
      const smf = smfOf(FILES[name]),
        parts = partsOf(smf);
      page.smf = smf;
      page.name = name;
      page.parts = parts;
      page.choice = page.box?.defaults(parts) ?? new Map();
      p.el('#piece').value = 'file';
      p.el('#piece').fire('change', { isTrusted: trusted });
      await wait();
    },
    /** 曲の一覧の曲を選ぶ（ファイルは閉じる）。trusted なら、利用者が選んだことにする */
    choose: async (v: string, trusted = false) => {
      page.smf = null;
      p.el('#piece').value = v;
      p.el('#piece').fire('change', { isTrusted: trusted });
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
    /** 演奏の位置の欄の今の小節 */
    bar: () => String(p.el('#tp-bar').textContent),
    /** 演奏中か */
    playing: () => p.el('#tp-stT').textContent === '演奏中',
    click: async () => {
      p.el('#tp-pp').fire('click');
      await wait();
    },
    /** 演奏の位置の欄をキーで末尾の小節へ動かす */
    toEnd: async () => {
      p.el('#tp-trk').fire('keydown', { key: 'End', preventDefault: () => undefined });
      await vi.advanceTimersByTimeAsync(500);
    },
  };
}

describe.each([
  ['ピアノ', openPiano],
  ['オルガン', openOrgan],
  ['ヴァイオリン', openViolin],
  ['ギター', openGuitar],
  ['トランペット', openTrumpet],
  ['FM 音源', openFmSynth],
])('%sの曲の読み込みの間に、別のファイルの曲へ替えたとき', (_, openPage) => {
  const start = () => startPage(openPage);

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
    expect(String(p.el(p.msg).textContent)).not.toMatch(FAILED);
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
    expect(String(p.el(p.msg).textContent)).not.toMatch(FAILED);
  });

  it('替える前の読み込みが後に終わっても、弾くのは替えた曲', async () => {
    const p = await start();
    await p.open('a');
    await p.open('b');
    await p.load('b');
    await p.load('a');
    await p.click();
    expect(p.played()).toContain('b');
    expect(p.played()).not.toContain('a');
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

/** 曲の準備を待つ間の操作は、準備が済んだあとの同じ操作と同じ結果になる */
describe.each<[string, Open, string, boolean]>([
  /* 最後は、弾き始める位置より前の音を、音を出す側へ渡さないか（渡さなければ、渡した音の数で弾き始めた位置が分かる） */
  ['ピアノ', openPiano, 'piano', false],
  ['オルガン', openOrgan, 'organ', false],
  ['ヴァイオリン', openViolin, 'violin', false],
  ['ギター', openGuitar, 'guitar', false],
  ['トランペット', openTrumpet, 'trumpet', true],
  ['FM 音源', openFmSynth, 'fm-synth', false],
])('%sの曲の準備を待つ間の操作', (_, openPage, dir, skipsBefore) => {
  /** 曲の一覧の、最初の曲とその次の曲 */
  const pieces = async () => {
    const { PIECES } = (await import(`../src/tools/${dir}/score`)) as { PIECES: readonly PieceHead[] };
    return [PIECES[0].v, PIECES[1].v];
  };
  const settle = async () => {
    await vi.dynamicImportSettled();
    await wait();
  };
  /** ファイルの曲を読み込んで、音の準備を待つ間に弾き始める。release で準備が終わる */
  async function waiting(name: Name = 'b') {
    const p = await startPage(openPage);
    await p.open(name);
    await p.load(name);
    const done = p.hold();
    await p.click();
    return {
      ...p,
      release: async () => {
        done();
        await settle();
      },
    };
  }

  it('もう一度押したら、始めない', async () => {
    const p = await waiting();
    await p.click();
    await p.release();
    expect(p.playing()).toBe(false);
  });

  it('位置を動かしたら、動かした先から弾く', async () => {
    const p = await waiting();
    await p.toEnd();
    await p.release();
    expect(p.playing()).toBe(true);
    expect(p.bar()).toBe('5');
    if (skipsBefore) expect(p.played()).toHaveLength(1);
  });

  it('動かさなければ、曲の頭から弾く', async () => {
    const p = await waiting();
    await p.release();
    expect(p.playing()).toBe(true);
    expect(p.bar()).toBe('1');
  });

  it('別のファイルの曲を開いたら、操作するまで弾かない', async () => {
    const p = await waiting('a');
    await p.open('b');
    await p.release();
    await p.load('b');
    expect(p.playing()).toBe(false);
    expect(p.played()).toEqual([]);
  });

  it('一覧の曲へ替えたら、操作するまで弾かない', async () => {
    const p = await waiting();
    await p.choose((await pieces())[1]);
    await p.release();
    expect(p.playing()).toBe(false);
    expect(p.played()).toEqual([]);
  });

  it('曲を選び直して元の曲へ戻しても、操作するまで弾かない', async () => {
    const p = await startPage(openPage),
      [first, second] = await pieces();
    await p.choose(first);
    await settle();
    const done = p.hold();
    await p.click();
    await p.choose(second);
    await p.choose(first);
    done();
    await settle();
    expect(p.playing()).toBe(false);
  });

  it('利用者が曲を選び直したら、新しい曲を頭から弾く', async () => {
    const p = await waiting('a');
    await p.toEnd();
    await p.choose((await pieces())[1], true);
    await p.release();
    await settle();
    expect(p.playing()).toBe(true);
    expect(p.bar()).toBe('1');
  });
});

describe('トランペットの曲の準備を待つ間に手で吹いたとき', () => {
  /** 曲を読み込んで、音の準備を待つ間に弾き始める */
  async function waiting() {
    const p = await startPage(openTrumpet);
    await p.open('b');
    await p.load('b');
    const done = p.hold();
    await p.click();
    return {
      ...p,
      release: async () => {
        done();
        await vi.dynamicImportSettled();
        await wait();
      },
    };
  }

  it('息を吹き込んだら、曲は始めない（曲を弾いている間に吹いたときと同じ）', async () => {
    const p = await waiting();
    p.el('#blowBtn').fire('pointerdown', { pointerId: 1 });
    await p.release();
    expect(p.playing()).toBe(false);
    expect(p.played()).toEqual([]);
  });

  it('ピストンを押したら、曲は始めない', async () => {
    const p = await waiting();
    p.el('#vk-0').fire('click');
    await p.release();
    expect(p.playing()).toBe(false);
    expect(p.played()).toEqual([]);
  });
});

/** ページが覚えている曲のデータを持たない曲を選び、その曲のファイルの import() を失敗させる */
interface Broken {
  /** 失敗させる曲のファイル（src/tools/ から） */
  file: string;
  /** 曲の欄で選ぶ値 */
  v: string;
  /** Worker へ頼む曲の名前 */
  id: string;
  /** Worker が返すデータ（別の曲のもの。選んだ曲の拍子で数えた小節の数で、このデータを使ったと分かる） */
  data: () => Promise<unknown>;
  bars: string;
  /** メッセージを出す欄 */
  msg?: string;
}
const beatData =
  (path: string, v: string): Broken['data'] =>
  async () =>
    ((await import(path)) as { pieceOf: (v: string) => { load: () => Promise<unknown> } }).pieceOf(v).load();
const partData =
  (page: string, file: string): Broken['data'] =>
  async () =>
    ((await import(`../src/tools/${page}/scores/load.ts`)) as { loadScore: (f: string) => Promise<unknown> }).loadScore(
      file,
    );

describe.each<[string, Open, Broken]>([
  [
    'ピアノ',
    openPiano,
    {
      file: 'piano/scores/gymnopedie1',
      v: 'gymno1',
      id: 'gymno1',
      data: beatData('../src/tools/piano/score', 'gymno2'),
      bars: '65',
    },
  ],
  [
    'オルガン',
    openOrgan,
    {
      file: 'organ/scores/bwv645',
      v: 'bwv645',
      id: 'bwv645',
      data: beatData('../src/tools/organ/score', 'bwv582'),
      bars: '220',
    },
  ],
  [
    'ヴァイオリン',
    openViolin,
    {
      file: 'violin/scores/bwv1004-2',
      v: 'corrente',
      id: 'bwv1004-2',
      data: partData('violin', 'bwv1004-1'),
      bars: '67',
    },
  ],
  [
    'ギター',
    openGuitar,
    {
      file: 'guitar/chaconne',
      v: 'bwv1004',
      id: 'bwv1004',
      data: async () => ({ notes: [{ t: 0, d: 9, s: 0, f: 0 }], tempo: [] }),
      bars: '3',
    },
  ],
  [
    'トランペット',
    openTrumpet,
    {
      file: 'trumpet/scores/bwv-anh114',
      v: 'minuet',
      id: 'bwv-anh114',
      data: partData('trumpet', 'ave-maria'),
      bars: '36',
    },
  ],
  [
    'FM 音源',
    openFmSynth,
    {
      file: 'fm-synth/scores/entertainer',
      v: 'entertainer',
      id: 'entertainer',
      data: beatData('../src/tools/fm-synth/score', 'maple'),
      bars: '144',
      msg: '#pl-msg',
    },
  ],
])('%sの曲のデータの import() が失敗したとき', (_, openPage, broken) => {
  /** ページを開いて、読み直しの Worker が返す応答を reply にする。asked は Worker へ頼んだ曲の名前 */
  async function start(reply: (data: unknown) => object) {
    const p = await openPage(),
      data = await broken.data(),
      asked: string[] = [];
    vi.doMock(`../src/tools/${broken.file}`, () => {
      throw new Error(broken.file);
    });
    vi.spyOn(FakeWorker.prototype, 'postMessage').mockImplementation(function (this: FakeWorker, m?: unknown) {
      if (typeof m !== 'string') return;
      asked.push(m);
      this.onmessage?.({ data: reply(data) });
    });
    return {
      asked,
      msg: () => String(p.el(broken.msg ?? '#snd-msg').textContent),
      bars: () => p.el('#tp-bars').textContent,
      select: async () => {
        p.el(broken.msg ?? '#snd-msg').textContent = '';
        p.el('#piece').value = broken.v;
        p.el('#piece').fire('change', { isTrusted: false });
        await vi.dynamicImportSettled();
        await wait();
      },
    };
  }

  it('Worker で読み直して、知らせずに小節を出す', async () => {
    const p = await start((data) => ({ data }));
    await p.select();
    expect(p.asked).toContain(broken.id);
    expect(String(p.bars())).toBe(broken.bars);
    expect(p.msg()).not.toMatch(FAILED);
  });

  it('Worker でも読めなければ知らせ、選び直すと読み直す', async () => {
    let ok = false;
    const p = await start((data) => (ok ? { data } : {}));
    await p.select();
    expect(p.msg()).toMatch(FAILED);
    ok = true;
    await p.select();
    expect(String(p.bars())).toBe(broken.bars);
  });
});
