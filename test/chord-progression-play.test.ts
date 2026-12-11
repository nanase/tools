/**
 * コード進行のページの演奏の開始: 音の準備（ワークレットの読み込み）を待つ間の押し直しと、スマートフォンで画面を隠したとき。
 * play.ts と state.ts をそのまま読み込み、描画と画面の部品を偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '../src/lib/music/midi-file';
import { parseSmf } from '../src/lib/music/smf';
import { midiSong } from '../src/tools/chord-progression/midi-play';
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
vi.mock('../src/tools/chord-progression/view', () => ({
  draw: () => {},
  hitParts: () => {},
  posText: () => {},
  showEd: () => {},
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
