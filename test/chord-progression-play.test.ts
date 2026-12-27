/**
 * コード進行のページの演奏の操作: 音の準備（ワークレットの読み込み）を待つ間の押し直し・位置の移動・和音の削除・試聴・
 * AudioContext の停止と、スマートフォンで画面を隠したとき。演奏中の小節の移動と「解析に使う」の切り替え、別の曲を開く操作。
 * 和音を消すか並べ替えた後と、止めて「解析に使う」を切り替えた後の位置。パートを切り替えた後と、和音の途中から弾くときの伸ばす音。
 * play.ts・edit.ts・state.ts などをそのまま読み込み、描画と画面の部品を偽物にする（トロッコの位置だけは view.ts を読む）
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '../src/lib/music/midi-file';
import { parseSmf } from '../src/lib/music/smf';
import { type MidiSong, midiSong } from '../src/tools/chord-progression/midi-play';
import { chordSmf, chordTrack } from './helpers/chord-smf';
import { FakeAc, stubAudio } from './helpers/fake-audio';
import type { Fake } from './helpers/fake-element';
import { smfBytes } from './smf-bytes';

vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => {} }));
/** 音のメッセージの欄に書いた文 */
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
/** 位置の表示を書き直した和音の番号 */
const shown = vi.hoisted(() => [] as number[]);
vi.mock('../src/tools/chord-progression/view', async () => {
  const { fakeElement } = await import('./helpers/fake-element');
  return {
    draw: () => {},
    hitParts: () => {},
    posText: (k: number) => shown.push(k),
    showEd: () => {},
    renderParts: () => {},
    reveal: () => {},
    mapw: fakeElement(),
    plistEl: fakeElement(),
    srcEl: fakeElement(),
  };
});
vi.mock('../src/tools/chord-progression/controls', () => ({ syncControls: () => {}, syncMidi: () => {} }));
vi.mock('../src/tools/chord-progression/pops', () => ({ popOpen: () => {}, songBtn: {}, songPop: {} }));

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
  shown.length = 0;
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
    expect(notice.text).toBe('音を出せませんでした。');
  });

  it('音の準備が例外で終わったら知らせて、次に押すと弾く', async () => {
    const { play, isPlaying, audio } = await open();
    vi.spyOn(audio, 'ready').mockRejectedValueOnce(new Error('init'));
    await play();
    expect(notice.text).toBe('音を出せませんでした。');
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

/**
 * サンプルの曲を開いたページ。file を渡すと MIDI ファイル（true なら chordFile の曲）を開き、use のパートで解析する。
 * 小節の移動・和音の削除・「新規」は、画面のボタンを押して起こす
 */
async function openPage(file: boolean | MidiSong = false, use?: string[]) {
  const state = await import('../src/tools/chord-progression/state');
  if (file) {
    const m = file === true ? chordFile() : file;
    state.S.M = { m, use: new Set(use ?? m.parts.map((p) => p.id)), mute: new Set(), band: false, prog: new Map() };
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
    note,
    openNew: () => fire($('#cp-new')),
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

  it('弾き始める和音が末尾から消えると、先頭を基準に小節を移す', async () => {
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

  /* 弾いている最後の和音を消したときと同じく、次は繰り返しで先頭に戻るか、そこで終わる */
  it.each([
    ['繰り返すと先頭から弾く', true],
    ['繰り返さないと弾かずに終わる', false],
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
  ])('スマートフォンで画面を隠して止めた分の通知が%s届いても、読み終える前に戻れば弾く', async (_, early) => {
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

/** 偽の AudioContext の時計を t [s] まで進め、その間の予約を走らせる（予約が止まっていた扱いにならない幅で刻む） */
async function runTo(t: number): Promise<void> {
  const ac = acs[0];
  while (ac.currentTime < t - 1e-9) {
    Object.assign(ac, { currentTime: Math.min(t, ac.currentTime + 0.1) });
    await vi.advanceTimersByTimeAsync(25);
  }
}

/** k 番目の和音を鳴らしているところ */
async function sounding(k: number) {
  const p = await openPage();
  p.S.sel = k;
  void p.play();
  await loaded();
  await runTo(0.1);
  return p;
}

/** MIDI ファイルのページで、パートの表の「解析に使う」を押す手段を作る */
async function useSwitch() {
  await import('../src/tools/chord-progression/midi');
  const { plistEl } = await import('../src/tools/chord-progression/view');
  return (id: string, checked: boolean) =>
    (plistEl as unknown as Fake).fire('change', {
      target: { checked, dataset: { a: 'use' }, closest: () => ({ dataset: { p: id } }) },
    });
}

describe('演奏中に和音を消した後の小節の移動', () => {
  it('鳴っている末尾の和音を消すと、繰り返しで戻る先の先頭を基準に移る', async () => {
    const p = await sounding(7);
    const want = p.S.entries.find((e) => e.bar === 2)?.c.id;
    p.remove(7);
    p.next();
    expect(p.startedId()).toBe(want);
  });

  it('鳴っている和音より前を消しても、鳴っている和音の小節から移る', async () => {
    const p = await sounding(3);
    const want = p.S.song.chords[4].id;
    p.remove(0);
    p.next();
    expect(p.startedId()).toBe(want);
  });

  it('鳴っている途中の和音を消すと、次の和音がその小節に来たものとして移る', async () => {
    const p = await sounding(3);
    const want = p.S.song.chords[5].id;
    p.remove(3);
    p.next();
    expect(p.startedId()).toBe(want);
  });
});

/** 120 拍/分の 1 小節の秒数と、弾き始めまでの秒 */
const BAR = 2,
  LEAD = 0.08;
const C = [48, 64, 67],
  F = [53, 69, 72],
  G = [55, 71, 74];

describe('MIDI ファイルの、複数の小節にまたがる和音の中の小節の移動', () => {
  /** 3 小節の C と 1 小節の F */
  async function openLong() {
    const smf = parseSmf(chordSmf([C, C, C, F]));
    const p = await openPage(midiSong('long', smf, partsOf(smf)));
    expect(p.S.entries.map((e) => [e.start, e.beats])).toEqual([
      [0, 12],
      [12, 4],
    ]);
    return p;
  }
  /** 弾き始めて、拍 b まで進める */
  async function playTo(b: number) {
    const p = await openLong();
    void p.play();
    await loaded();
    await runTo(LEAD + (b / 4) * BAR);
    return p;
  }

  it('演奏中に次へ押すと、今いる小節の次の小節へ移る', async () => {
    const p = await playTo(5);
    p.next();
    expect(p.mplay.beat()).toBe(8);
  });

  it('演奏中に前へ押すと、小節の先頭から 1 拍以内なら 1 つ前の小節へ移る', async () => {
    const p = await playTo(4.5);
    p.prev();
    expect(p.mplay.beat()).toBe(0);
  });

  it('演奏中に前へ押すと、小節の先頭から 1 拍より後ろならその小節の先頭へ移る', async () => {
    const p = await playTo(10);
    p.prev();
    expect(p.mplay.beat()).toBe(8);
  });

  it('止めて小節を移すと、移した小節から弾く', async () => {
    const p = await openLong();
    p.next();
    p.next();
    void p.play();
    await loaded();
    expect(p.mplay.beat()).toBe(8);
  });

  it('止めて次へ 3 回、前へ 1 回押すと、3 小節目から弾く', async () => {
    const p = await openLong();
    p.next();
    p.next();
    p.next();
    p.prev();
    void p.play();
    await loaded();
    expect(p.mplay.beat()).toBe(8);
  });

  /** 偽物にしない view.ts（トロッコの位置と、位置の表示を読む） */
  const actualView = () =>
    vi.importActual<typeof import('../src/tools/chord-progression/view')>('../src/tools/chord-progression/view');
  /** 位置の表示の小節と、地図の点に書く小節 */
  async function shownBars(p: Awaited<ReturnType<typeof openLong>>) {
    const view = await actualView();
    view.posText(p.isPlaying() ? p.curK() : p.S.cue);
    return [notice.text.split(' · ')[0], view.mapState().bar];
  }

  it('止めて小節を移すと、緊張のレールのトロッコを移した小節の先頭に置く', async () => {
    const p = await openLong();
    const { coasterState } = await actualView();
    p.next();
    expect(coasterState().cart).toBe(4);
  });

  it('止めて小節を移すと、位置の表示と地図の番号は移した小節', async () => {
    const p = await openLong();
    p.next();
    p.next();
    expect(await shownBars(p)).toEqual(['3 小節', 3]);
  });

  it('演奏中の位置の表示と地図の番号は、和音の先頭ではなく今いる拍の小節', async () => {
    const p = await playTo(5);
    expect(await shownBars(p)).toEqual(['2 小節', 2]);
  });

  it('止めて小節を移した後で駅を押すと、その和音の先頭から弾く', async () => {
    const p = await openLong();
    p.next();
    p.cueTo(1);
    void p.play();
    await loaded();
    expect(p.mplay.beat()).toBe(12);
  });

  it('移した小節から弾いて一時停止すると、和音の先頭から弾き直す', async () => {
    const p = await openLong();
    p.next();
    await Promise.all([p.play(), loaded()]);
    await p.play();
    void p.play();
    await loaded();
    expect(p.mplay.beat()).toBe(0);
  });

  it('移した小節から弾いた後で OS が AudioContext を止めても、和音の先頭から弾き直す', async () => {
    const p = await openLong();
    p.next();
    await Promise.all([p.play(), loaded()]);
    stopByOs();
    expect(p.isPlaying()).toBe(false);
    void p.play();
    await loaded();
    expect(p.mplay.beat()).toBe(0);
  });

  it('止めて小節を移した後で解析に使うパートを変えても、移した小節から弾く', async () => {
    const smf = parseSmf(smfBytes(1, 480, [chordTrack([C, C, C, F]), chordTrack([F, F, G, G], 1)]));
    const m = midiSong('two', smf, partsOf(smf));
    const [a, b] = m.parts.map((x) => x.id);
    const p = await openPage(m, [a]);
    p.next();
    p.next();
    expect(p.S.cue).toBe(0);
    p.S.M?.use.add(b);
    p.S.M?.use.delete(a);
    expect(p.reanalyze()).toBe(true);
    /* 推定し直すと 3 小節目は 2 つ目の和音になる */
    expect(p.S.cue).toBe(1);
    void p.play();
    await loaded();
    expect(p.mplay.beat()).toBe(8);
  });
});

describe('MIDI ファイルの演奏中の「解析に使う」の切り替え', () => {
  /** C を 4 小節鳴らすパートと、F を 4 小節鳴らすパート */
  function twoParts() {
    const smf = parseSmf(smfBytes(1, 480, [chordTrack([C, C, C, C]), chordTrack([F, F, F, F], 1)]));
    return midiSong('two', smf, partsOf(smf));
  }

  it('今の小節は前の和音のまま弾き、次の小節からバンドが新しい和音を弾く', async () => {
    const m = twoParts();
    const [a, b] = m.parts.map((x) => x.id);
    const p = await openPage(m, [a]);
    const use = await useSwitch();
    if (p.S.M) p.S.M.band = true;
    void p.play();
    await loaded();
    await runTo(LEAD + BAR / 4);
    use(b, true);
    use(a, false);
    expect(p.S.song.chords.map((c) => c.r)).toEqual([5]);
    await runTo(LEAD + 2.5 * BAR);
    /** 秒 from から to までに鳴り始めるベースの音名 */
    const roots = (from: number, to: number) => [
      ...new Set(
        p.note.mock.calls
          .filter(([x, w]) => x.v === 'bass' && w >= from - 1e-6 && w < to - 1e-6)
          .map(([x]) => x.m % 12),
      ),
    ];
    /* 1 拍ごとの型の中の 5 度を除き、小節の先頭の根音を比べる */
    expect(roots(LEAD, LEAD + 0.1)).toEqual([0]);
    expect(roots(LEAD + BAR, LEAD + BAR + 0.1)).toEqual([5]);
    expect(roots(LEAD + 2 * BAR, LEAD + 2 * BAR + 0.1)).toEqual([5]);
    /* 切り替えた後も、今の小節の残りは C の音 */
    expect(roots(LEAD + BAR / 2, LEAD + BAR)).not.toContain(5);
  });
});

describe('試聴を待つ間に別の曲を開く', () => {
  it('前の曲の和音は鳴らさない', async () => {
    const p = await openPage();
    await import('../src/tools/chord-progression/library');
    p.preview(1);
    p.openNew();
    await loaded();
    expect(p.S.song.chords).toHaveLength(0);
    expect(p.previews()).toBe(0);
  });
});

describe('演奏中に和音を消すか並べ替えた後の位置', () => {
  /** from 番目の和音を to 番目へ移す（緊張のレールの駅のドラッグと同じ変え方） */
  function move(p: Awaited<ReturnType<typeof sounding>>, from: number, to: number): void {
    const [c] = p.S.song.chords.splice(from, 1);
    p.S.song.chords.splice(to, 0, c);
    p.changed();
  }

  it.each([
    ['前の和音を消す', (p: Awaited<ReturnType<typeof sounding>>) => p.remove(0), 2],
    ['鳴っている和音を後ろへ移す', (p: Awaited<ReturnType<typeof sounding>>) => move(p, 3, 5), 5],
    ['後ろの和音を前へ移す', (p: Awaited<ReturnType<typeof sounding>>) => move(p, 6, 0), 4],
  ])('%sと、位置と地図の強調は鳴っている和音を指し、止めてもそのまま', async (_, edit, want) => {
    const p = await sounding(3),
      id = p.S.song.chords[3].id;
    edit(p);
    expect(p.curK()).toBe(want);
    expect(shown.at(-1)).toBe(want);
    await p.play();
    expect(p.S.cue).toBe(want);
    expect(p.S.song.chords[p.S.cue].id).toBe(id);
    expect(shown.at(-1)).toBe(want);
  });

  it('鳴っている末尾の和音を消して止めると、繰り返しで戻る先の先頭を指す', async () => {
    const p = await sounding(7);
    p.remove(7);
    expect(p.curK()).toBe(0);
    await p.play();
    expect(p.S.cue).toBe(0);
    expect(shown.at(-1)).toBe(0);
  });

  it('和音をすべて消すと、指す和音はない', async () => {
    const p = await sounding(3);
    p.S.song.chords = [];
    p.changed();
    expect(p.curK()).toBe(-1);
  });
});

describe('MIDI ファイルを止めて「解析に使う」を切り替えた後の位置', () => {
  /** C・C・C・F のパートと、C・F・G・G のパート。前者の和音は 2 つ、後者は 3 つ */
  async function openTwo() {
    const smf = parseSmf(smfBytes(1, 480, [chordTrack([C, C, C, F]), chordTrack([C, F, G, G], 1)]));
    const m = midiSong('two', smf, partsOf(smf));
    const [a, b] = m.parts.map((x) => x.id);
    const p = await openPage(m, [a]);
    const use = await useSwitch();
    return {
      ...p,
      switchParts: () => {
        use(b, true);
        use(a, false);
      },
    };
  }

  it('駅で選んだ和音の先頭の拍を保つ', async () => {
    const p = await openTwo();
    p.cueTo(1);
    p.switchParts();
    expect(p.hereBeat()).toBe(12);
    void p.play();
    await loaded();
    expect(p.mplay.beat()).toBe(12);
  });

  it('一時停止した拍を保つ', async () => {
    const p = await openTwo();
    p.cueTo(1);
    await Promise.all([p.play(), loaded()]);
    await runTo(LEAD + 0.25);
    await p.play();
    p.switchParts();
    expect(p.hereBeat()).toBe(12);
  });

  it('位置の表示を、推定し直した和音で書き直す', async () => {
    const p = await openTwo();
    p.cueTo(1);
    shown.length = 0;
    p.switchParts();
    expect(shown.at(-1)).toBe(p.S.cue);
    expect(p.S.cue).toBe(p.entryAt(12));
  });
});

describe('MIDI ファイルの演奏中にパートを切り替えた後の伸ばす音', () => {
  /** 小節ごとに chords を鳴らすパートと、メロディのパートを開いて、1 小節目の 1 拍目の後まで弾く */
  async function playing(chords: number[][], band = true) {
    const smf = parseSmf(smfBytes(1, 480, [chordTrack(chords), chordTrack(chords, 1)]));
    const m = midiSong('two', smf, partsOf(smf));
    const [a, b] = m.parts.map((x) => x.id);
    const p = await openPage(m, [a]);
    const use = await useSwitch();
    const { plistEl, srcEl } = await import('../src/tools/chord-progression/view');
    if (p.S.M) p.S.M.band = band;
    /** 消した bus */
    const dead = new Set<unknown>();
    for (const f of ['drop', 'release'] as const) vi.spyOn(p.audio, f).mockImplementation((g) => void dead.add(g));
    void p.play();
    await loaded();
    await runTo(LEAD + BAR / 4);
    return {
      ...p,
      use: () => use(b, true),
      mute: () =>
        (plistEl as unknown as Fake).fire('click', {
          target: { closest: () => ({ closest: () => ({ dataset: { p: b } }) }) },
        }),
      source: (v: 'orig' | 'band') =>
        (srcEl as unknown as Fake).fire('click', { target: { closest: () => ({ dataset: { v } }) } }),
      /** 今鳴っていて、秒 until まで伸びるコーラスの音の数 */
      held: (until: number) =>
        p.note.mock.calls.filter(
          ([x, w, end, g]) => x.v === 'cho' && !dead.has(g) && w <= LEAD + BAR / 4 + 1e-6 && end >= until - 1e-6,
        ).length,
    };
  }

  it.each([
    ['ミュート', 'mute'],
    ['解析に使うパート', 'use'],
  ] as const)('%sを切り替えても、コーラスは和音の終わりまで伸びる', async (_, how) => {
    const p = await playing([C, F, G, G]);
    expect(p.held(LEAD + BAR)).toBe(3);
    p[how]();
    expect(p.held(LEAD + BAR)).toBe(3);
  });

  it('次の小節にまたがる和音は、推定し直すと小節の先頭までコーラスが伸びる', async () => {
    const p = await playing([C, C, C, C]);
    p.use();
    expect(p.held(LEAD + BAR)).toBe(3);
    /* 小節の先頭で分けた先の和音まで重ねて伸ばさない */
    expect(p.held(LEAD + 2 * BAR)).toBe(0);
  });

  it('原曲からバンドへ切り替えると、鳴っている和音のコーラスを伸ばす', async () => {
    const p = await playing([C, F, G, G], false);
    expect(p.held(LEAD + BAR)).toBe(0);
    p.source('band');
    expect(p.held(LEAD + BAR)).toBe(3);
  });

  it('推定し直して次の和音が転調になると、鳴っている和音の終わりでドラムが弱いフィルを叩く', async () => {
    const p = await playing([C, F, G, G]);
    p.S.song.chords[1].mod = { t: 5, m: 'maj' };
    p.mplay.resync();
    await runTo(LEAD + BAR);
    const fill = p.note.mock.calls.filter(
      ([x, w]) => x.v === 'snare' && x.vel === 0.7 && w > LEAD + BAR / 2 && w < LEAD + BAR,
    );
    expect(fill).toHaveLength(1);
  });

  it('バンドから原曲へ切り替えると、コーラスは止まる', async () => {
    const p = await playing([C, F, G, G]);
    p.source('orig');
    expect(p.held(LEAD + BAR)).toBe(0);
  });

  it('メトロノームを切り替えても、コーラスは和音の終わりまで伸びる', async () => {
    const p = await playing([C, F, G, G]);
    p.S.met = true;
    p.mplay.rebar();
    expect(p.held(LEAD + BAR)).toBe(3);
  });
});

describe('MIDI ファイルを和音の途中の拍から弾くときの伸ばす音', () => {
  /** 3 小節の C と 1 小節の F を、バンドで開く */
  async function openLong() {
    const smf = parseSmf(chordSmf([C, C, C, F]));
    const p = await openPage(midiSong('long', smf, partsOf(smf)));
    if (p.S.M) p.S.M.band = true;
    return p;
  }
  /** 鳴らしたコーラスの音の、鳴り始めと終わりの秒 */
  const chorus = (p: Awaited<ReturnType<typeof openLong>>) =>
    p.note.mock.calls.filter(([x]) => x.v === 'cho').map(([, w, end]) => [w, end]);

  it('止めて小節を移してから弾くと、コーラスは和音の終わりまで鳴る', async () => {
    const p = await openLong();
    p.next();
    void p.play();
    await loaded();
    const got = chorus(p);
    expect(got).toHaveLength(3);
    /* 2 小節目の先頭から、和音の終わりまでの 2 小節 */
    for (const [w, end] of got) {
      expect(w).toBeCloseTo(LEAD);
      expect(end).toBeCloseTo(LEAD + 2 * BAR + 0.05);
    }
  });

  it('演奏中に小節を移しても、コーラスは和音の終わりまで鳴る', async () => {
    const p = await openLong();
    void p.play();
    await loaded();
    await runTo(LEAD + BAR / 4);
    p.note.mockClear();
    p.next();
    expect(chorus(p)).toHaveLength(3);
  });
});

describe('演奏中に和音を消すか元に戻した後の、次に鳴る和音', () => {
  /** 演奏が予約した和音の id の並び */
  const queued = (p: Awaited<ReturnType<typeof sounding>>) => p.player.occ.map((o) => o.id);

  it('元に戻しても、鳴っている和音をもう一度鳴らさず、次の和音へ続く', async () => {
    const p = await sounding(3),
      ids = p.S.song.chords.map((c) => c.id);
    p.remember();
    p.S.song.chords[6].b = 1;
    p.changed();
    expect(p.travelTo(p.undo, p.redo)).toBe(true);
    p.changed();
    expect(p.S.song.chords.map((c) => c.id)).toEqual(ids);
    await runTo(1.5 * BAR);
    expect(queued(p).slice(0, 2)).toEqual([ids[3], ids[4]]);
  });

  it('やり直しでも、和音の id は変わらない', async () => {
    const p = await sounding(3),
      ids = p.S.song.chords.map((c) => c.id);
    p.remember();
    p.S.song.chords[6].b = 1;
    p.changed();
    expect(p.travelTo(p.undo, p.redo)).toBe(true);
    expect(p.travelTo(p.redo, p.undo)).toBe(true);
    expect(p.S.song.chords.map((c) => c.id)).toEqual(ids);
  });

  it('鳴っている和音を消して、続けてそれより前の和音を消しても、次の和音が飛ばない', async () => {
    const p = await sounding(3),
      want = p.S.song.chords[4].id;
    p.remove(3);
    p.remove(0);
    await runTo(1.5 * BAR);
    expect(queued(p)[1]).toBe(want);
    expect(p.curK()).toBe(p.S.song.chords.findIndex((c) => c.id === want));
  });

  it('鳴っている和音を消して、続けて次の和音も消すと、その次の和音へ続く', async () => {
    const p = await sounding(3),
      want = p.S.song.chords[5].id;
    p.remove(3);
    p.remove(3);
    await runTo(1.5 * BAR);
    expect(queued(p)[1]).toBe(want);
  });

  it('鳴っている末尾の和音を消して、続けて前の和音を消すと、繰り返しで先頭に戻る', async () => {
    const p = await sounding(7),
      want = p.S.song.chords[0].id;
    p.remove(7);
    p.remove(6);
    await runTo(1.5 * BAR);
    expect(queued(p)[1]).toBe(want);
  });
});

describe('MIDI ファイルのバンドを並べ直したときのギター', () => {
  /** ギターの撥弦を送る呼び出しの、時刻と音 */
  async function plucked(rebarAt: number) {
    const smf = parseSmf(chordSmf([C, F, G, G])),
      p = await openPage(midiSong('x', smf, partsOf(smf)));
    if (p.S.M) p.S.M.band = true;
    /* ギターの音だけ本物にする（モジュールは試験ごとに読み直すので、ここで読む） */
    const { CpAudio } = await import('../src/tools/chord-progression/audio'),
      { GtrVoices } = await import('../src/tools/chord-progression/gtr');
    const real = CpAudio.prototype.note.bind(p.audio);
    p.note.mockImplementation((x, w, e, d) => (x.v === 'gtr' ? real(x, w, e, d) : undefined));
    const got: string[] = [];
    vi.spyOn(GtrVoices.prototype, 'pluck').mockImplementation(
      (_k, _t, m, at) => void got.push(`${at.toFixed(3)}:${m}`),
    );
    void p.play();
    await loaded();
    await runTo(rebarAt);
    p.S.met = true;
    p.mplay.rebar();
    await runTo(LEAD + BAR);
    return got;
  }

  it.each([
    ['まだ送っていない撥弦', LEAD + BAR / 4 + 0.02],
    ['もうワークレットへ送った撥弦', 0.75],
  ])('並べ直す直前に予約した%sを、二重に弾かない', async (_, at) => {
    const got = await plucked(at);
    expect(got.length).toBeGreaterThan(0);
    expect(new Set(got).size).toBe(got.length);
  });
});
