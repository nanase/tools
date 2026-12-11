/**
 * コード進行のページの演奏の開始: 音の準備（ワークレットの読み込み）を待つ間の押し直し・位置の移動・和音の削除・試聴・
 * AudioContext の停止と、スマートフォンで画面を隠したとき。play.ts・edit.ts・state.ts をそのまま読み込み、描画と画面の部品を偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '../src/lib/music/midi-file';
import { parseSmf } from '../src/lib/music/smf';
import { midiSong } from '../src/tools/chord-progression/midi-play';
import { chordSmf } from './helpers/chord-smf';
import { FakeAc, stubAudio } from './helpers/fake-audio';
import { smfBytes } from './smf-bytes';

vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => {} }));
/** 音の知らせの欄に書いた文 */
const notice = vi.hoisted(() => ({ text: '' }));
vi.mock('../src/lib/ui/dom', async () => ({
  ...(await import('./helpers/fake-page')).fakeDom(),
  setText: (_: string, s: string) => {
    notice.text = s;
  },
}));
vi.mock('../src/lib/ui/choice', async () => ({
  Choice: (await import('./helpers/fake-page')).fakeChoice(new Map()),
}));
vi.mock('../src/lib/ui/param', () => ({ ParamGroup: class {} }));
vi.mock('../src/tools/chord-progression/view', async () => ({
  draw: () => {},
  hitParts: () => {},
  posText: () => {},
  showEd: () => {},
  mapw: (await import('./helpers/fake-element')).fakeElement(),
}));

/** 端末と画面の状態 */
let page: { handheld: boolean; hidden: boolean; onVisibility: () => void };
/** 読み込み中のワークレットを読み終える手段 */
let loads: (() => void)[];
let acs: FakeAc[];
const raf = vi.fn();

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  page = { handheld: false, hidden: false, onVisibility: () => {} };
  loads = [];
  acs = [];
  raf.mockClear();
  notice.text = '';
  stubAudio();
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAc {
      constructor() {
        super();
        Object.assign(this, { audioWorklet: { addModule: () => new Promise<void>((ok) => loads.push(ok)) } });
        acs.push(this);
      }
    },
  );
  vi.stubGlobal('document', {
    get hidden() {
      return page.hidden;
    },
    addEventListener: (type: string, f: () => void) => {
      if (type === 'visibilitychange') page.onVisibility = f;
    },
    removeEventListener: () => {},
  });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' && page.handheld }));
  vi.stubGlobal('requestAnimationFrame', raf);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function hide(hidden: boolean): void {
  page.hidden = hidden;
  page.onVisibility();
}
/** ワークレットを読み終える（MIDI ファイルは、バンドの次に原曲の音源を読み込む） */
async function loaded(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    for (const ok of loads.splice(0)) ok();
    await vi.advanceTimersByTimeAsync(0);
  }
}
/** 1 小節の和音 2 つの MIDI ファイル */
function midi() {
  const smf = parseSmf(
    smfBytes(0, 480, [
      [
        [0, 0x90, 60, 100],
        [1920, 0x80, 60, 0],
        [0, 0x90, 65, 100],
        [1920, 0x80, 65, 0],
      ],
    ]),
  );
  return { m: midiSong('test', smf, partsOf(smf)), use: new Set<string>(), mute: new Set<string>(), band: false };
}

describe.each([
  ['地図の曲', false],
  ['MIDI ファイル', true],
])('%s の演奏の開始', (_, isMidi) => {
  async function open() {
    const state = await import('../src/tools/chord-progression/state');
    if (isMidi) state.S.M = { ...midi(), prog: new Map() };
    vi.spyOn(state.audio, 'note').mockImplementation(() => {});
    const { play } = await import('../src/tools/chord-progression/play');
    const halt = () => {
      state.player.halt(true);
      state.mplay.halt(true);
    };
    return { ...state, play, halt };
  }
  /** 演奏のタイマーの数（ギターの撥弦を送るタイマーを除く） */
  const loops = () => vi.getTimerCount() - 1;

  it('読み込み中に 2 回押すと、演奏中の押し直しと同じように弾かない', async () => {
    const { play, isPlaying } = await open();
    void play();
    void play();
    await loaded();
    expect(isPlaying()).toBe(false);
    expect(loops()).toBe(0);
    expect(raf).not.toHaveBeenCalled();
  });

  it('読み込み中に 3 回押すと、演奏のループは 1 本で、次に押すと止まる', async () => {
    const { play, isPlaying } = await open();
    void play();
    void play();
    void play();
    await loaded();
    expect(isPlaying()).toBe(true);
    expect(loops()).toBe(1);
    expect(raf).toHaveBeenCalledTimes(1);
    await play();
    expect(isPlaying()).toBe(false);
    /* 鳴っていた音を外すタイマーが済むまで進める */
    await vi.advanceTimersByTimeAsync(2000);
    expect(loops()).toBe(0);
  });

  it('読み込み中に止めて弾き直しても（曲を開き直すとき）、演奏のループは 1 本', async () => {
    const { play, halt } = await open();
    void play();
    halt();
    void play();
    await loaded();
    expect(loops()).toBe(1);
    expect(raf).toHaveBeenCalledTimes(1);
  });

  it('読み込み中にスマートフォンの画面を隠すと弾かず、戻って押すと弾く', async () => {
    page.handheld = true;
    const { play, isPlaying, audio } = await open();
    void play();
    hide(true);
    await loaded();
    expect(isPlaying()).toBe(false);
    expect(loops()).toBe(0);
    expect(audio.note).not.toHaveBeenCalled();
    expect(acs[0].state).toBe('suspended');
    hide(false);
    await loaded();
    expect(isPlaying()).toBe(false);
    await play();
    expect(isPlaying()).toBe(true);
    expect(loops()).toBe(1);
  });

  it('読み込み中に隠しても、読み終える前に戻れば弾く', async () => {
    page.handheld = true;
    const { play, isPlaying } = await open();
    void play();
    hide(true);
    hide(false);
    await loaded();
    expect(isPlaying()).toBe(true);
  });

  it('読み込み中に隠れて鳴らせなかったら、知らせる', async () => {
    page.handheld = true;
    const { play, isPlaying } = await open();
    vi.spyOn(FakeAc.prototype, 'resume').mockImplementation(() => Promise.resolve());
    void play();
    hide(true);
    await loaded();
    expect(isPlaying()).toBe(false);
    expect(notice.text).toBe('音を出せませんでした');
  });

  it('音の準備が例外で終わったら知らせて、次に押すと弾く', async () => {
    const { play, isPlaying, audio } = await open();
    vi.spyOn(audio, 'ready').mockRejectedValueOnce(new Error('init'));
    await play();
    expect(notice.text).toBe('音を出せませんでした');
    void play();
    await loaded();
    expect(isPlaying()).toBe(true);
  });

  it('PC では、読み込み中に画面を隠しても弾く', async () => {
    const { play, isPlaying } = await open();
    void play();
    hide(true);
    await loaded();
    expect(isPlaying()).toBe(true);
  });
});

/** ブラウザや OS が AudioContext を止める */
function stopByOs(): void {
  acs[0].state = 'suspended';
  acs[0].dispatchEvent(new Event('statechange'));
}
/** 小節ごとに C・F・G の和音を鳴らす MIDI ファイル */
function chordFile() {
  const smf = parseSmf(
    chordSmf([
      [48, 64, 67],
      [53, 69, 72],
      [55, 71, 74],
    ]),
  );
  return midiSong('test', smf, partsOf(smf));
}

/** サンプルの曲（isMidi なら chordFile の曲）を開いたページ。小節の移動と和音の削除は、画面のボタンを押して起こす */
async function openPage(isMidi = false) {
  const state = await import('../src/tools/chord-progression/state');
  if (isMidi) {
    const m = chordFile();
    state.S.M = { m, use: new Set(m.parts.map((p) => p.id)), mute: new Set(), band: false, prog: new Map() };
    expect(state.reanalyze()).toBe(true);
  }
  const note = vi.spyOn(state.audio, 'note').mockImplementation(() => {});
  const playTs = await import('../src/tools/chord-progression/play');
  const edit = await import('../src/tools/chord-progression/edit');
  const { $ } = await import('../src/lib/ui/dom');
  const { mapw } = await import('../src/tools/chord-progression/view');
  const fire = (el: unknown, e?: unknown) => (el as { fire: (t: string, e?: unknown) => void }).fire('click', e);
  return {
    ...state,
    ...playTs,
    ...edit,
    next: () => fire($('#cp-next')),
    prev: () => fire($('#cp-prev')),
    /** 選んだ和音の小窓の「削除」 */
    remove: (k: number) => {
      state.S.sel = k;
      fire(mapw, { target: { closest: () => ({ dataset: { a: 'del' } }) } });
    },
    /** 弾き始めた和音の id */
    startedId: () => state.player.occ[0]?.id,
    /** 試聴で鳴らした回数（試聴のベースは、演奏のベースと強さが違う） */
    previews: () => note.mock.calls.filter(([x]) => x.v === 'bass' && x.vel === 0.85).length,
  };
}

describe('音の準備を待つ間の位置の移動と和音の削除', () => {
  it('次の小節へ移ると、移った先から弾く', async () => {
    const p = await openPage();
    const want = p.S.entries.find((e) => e.bar === 2)?.c.id;
    void p.play();
    p.next();
    await loaded();
    expect(p.startedId()).toBe(want);
  });

  it('和音を押すと、その和音から弾く', async () => {
    const p = await openPage();
    const want = p.S.song.chords[3].id;
    void p.play();
    p.pick(3);
    await loaded();
    expect(p.startedId()).toBe(want);
  });

  it('弾き始める和音より前を消しても、同じ和音から弾く', async () => {
    const p = await openPage();
    const want = p.S.song.chords[3].id;
    p.S.sel = 3;
    void p.play();
    p.remove(0);
    await loaded();
    expect(p.startedId()).toBe(want);
  });

  it('弾き始める和音を消すと、次の和音から弾く', async () => {
    const p = await openPage();
    const want = p.S.song.chords[4].id;
    p.S.sel = 3;
    void p.play();
    p.remove(3);
    await loaded();
    expect(p.startedId()).toBe(want);
  });

  it('弾き始める和音が末尾から消えると、頭を基準に小節を移す', async () => {
    const p = await openPage();
    const last = p.S.song.chords.length - 1,
      want = p.S.entries.find((e) => e.bar === 2)?.c.id;
    p.S.sel = last;
    void p.play();
    p.remove(last);
    p.next();
    await loaded();
    expect(p.startedId()).toBe(want);
  });

  /* 弾いている最後の和音を消したときと同じく、次はくり返しで頭へ戻るか、そこで終わる */
  it.each([
    ['くり返すと頭から弾く', true],
    ['くり返さないと弾かずに終わる', false],
  ])('弾き始める和音が末尾から消えたら、%s', async (_, loop) => {
    const p = await openPage();
    p.S.loop = loop;
    const last = p.S.song.chords.length - 1;
    p.S.sel = last;
    void p.play();
    p.remove(last);
    await loaded();
    /* 偽の AudioContext の時計は進まないので、弾き始めの時刻の後へ進める */
    Object.assign(acs[0], { currentTime: 0.1 });
    await vi.advanceTimersByTimeAsync(100);
    expect(p.isPlaying()).toBe(loop);
    expect(p.startedId()).toBe(loop ? p.S.song.chords[0].id : undefined);
  });

  it('和音をすべて消すと弾かない', async () => {
    const p = await openPage();
    void p.play();
    p.S.song.chords = [];
    p.changed();
    await loaded();
    expect(p.isPlaying()).toBe(false);
    expect(raf).not.toHaveBeenCalled();
  });

  it('MIDI ファイルで次の小節へ移ると、その小節から弾く', async () => {
    const p = await openPage(true);
    void p.play();
    p.next();
    p.next();
    p.prev();
    await loaded();
    expect(p.mplay.beat()).toBe(4);
  });

  it('MIDI ファイルで和音を押すと、その和音から弾く', async () => {
    const p = await openPage(true);
    void p.play();
    p.cueTo(2);
    await loaded();
    expect(p.mplay.beat()).toBe(p.S.entries[2].start);
  });
});

describe('音の準備を待つ間の試聴', () => {
  it('止まっていて何も弾き始めていなければ、試聴する', async () => {
    const p = await openPage();
    p.preview(1);
    await loaded();
    expect(p.previews()).toBe(1);
  });

  it('弾き始めを待つ間に和音を押しても、試聴は重ねない', async () => {
    const p = await openPage();
    void p.play();
    p.pick(3);
    await loaded();
    expect(p.isPlaying()).toBe(true);
    expect(p.previews()).toBe(0);
  });

  it('試聴を待つ間に演奏を押すと、試聴は鳴らさない', async () => {
    const p = await openPage();
    p.preview(1);
    void p.play();
    await loaded();
    expect(p.isPlaying()).toBe(true);
    expect(p.previews()).toBe(0);
  });

  it('スマートフォンで試聴を待つ間に画面を隠すと、鳴らさない', async () => {
    page.handheld = true;
    const p = await openPage();
    p.preview(1);
    hide(true);
    await loaded();
    expect(p.previews()).toBe(0);
    expect(acs[0].state).toBe('suspended');
  });
});

describe('音の準備を待つ間の AudioContext の停止', () => {
  it.each([
    ['地図の曲', false],
    ['MIDI ファイル', true],
  ])('%s は、ブラウザや OS が止めたら弾かず、次に押すと弾く', async (_, isMidi) => {
    const p = await openPage(isMidi);
    void p.play();
    stopByOs();
    await loaded();
    expect(p.isPlaying()).toBe(false);
    await p.play();
    expect(p.isPlaying()).toBe(true);
  });

  it('試聴は鳴らさない', async () => {
    const p = await openPage();
    p.preview(1);
    stopByOs();
    await loaded();
    expect(p.previews()).toBe(0);
  });

  it.each([
    ['隠れている間に', true],
    ['戻った後で', false],
  ])('スマートフォンで画面を隠して止めた分の知らせが%s届いても、読み終える前に戻れば弾く', async (_, early) => {
    page.handheld = true;
    const p = await openPage();
    void p.play();
    hide(true);
    if (early) stopByOs();
    hide(false);
    if (!early) stopByOs();
    await loaded();
    expect(p.isPlaying()).toBe(true);
  });
});
