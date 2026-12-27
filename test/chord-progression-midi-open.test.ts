/**
 * コード進行のページで MIDI ファイルを開く操作: 開けないファイルを選んだときと、開くのをやめたときに、開いていた曲を残す。
 * midi.ts・library.ts・state.ts をそのまま読み込み、描画と画面の部品を偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chordSmf } from './helpers/chord-smf';

vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => {} }));
vi.mock('../src/lib/ui/dom', async () => ({
  ...(await import('./helpers/fake-page')).fakeDom(),
  esc: (s: string) => s,
}));
vi.mock('../src/tools/chord-progression/view', async () => {
  const { fakeElement } = await import('./helpers/fake-element');
  return {
    draw: () => {},
    reveal: () => {},
    showEd: () => {},
    renderParts: () => {},
    plistEl: fakeElement(),
    srcEl: fakeElement(),
  };
});
vi.mock('../src/tools/chord-progression/controls', () => ({ syncControls: () => {}, syncMidi: () => {} }));
vi.mock('../src/tools/chord-progression/play', () => ({
  play: async () => {},
  stopPreview: () => {},
  syncPlay: () => {},
}));
vi.mock('../src/tools/chord-progression/pops', () => ({ popOpen: () => {}, songBtn: {}, songPop: {} }));

/** 確認の窓で押すボタン */
let answer = true;

beforeEach(() => {
  vi.resetModules();
  answer = true;
  vi.stubGlobal('confirm', () => answer);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

const FIRST = chordSmf([
  [48, 64, 67],
  [53, 69, 72],
  [55, 71, 74],
]);
const SECOND = chordSmf([[57, 72, 76]]);
const DRUMS_ONLY = chordSmf([[36]], 9);

async function open() {
  const state = await import('../src/tools/chord-progression/state');
  await import('../src/tools/chord-progression/midi');
  const { $ } = await import('../src/lib/ui/dom');
  const input = $('#cp-midi') as unknown as { files: unknown; fire: (t: string) => Promise<void> };
  /** ファイルを選ぶ */
  const chooseFile = async (file: { name: string; arrayBuffer: () => Promise<ArrayBuffer> }) => {
    input.files = [file];
    await input.fire('change');
  };
  const choose = (name: string, data: Uint8Array) => chooseFile({ name, arrayBuffer: async () => data.slice().buffer });
  /** 開いている曲と、その状態 */
  const now = () => ({
    midi: state.S.M,
    song: state.S.song,
    chords: [...state.S.song.chords],
    sel: state.S.sel,
    cue: state.S.cue,
    entries: state.S.entries,
    dirty: state.S.dirty,
  });
  const message = () => ($('#cp-msg') as unknown as { textContent: string }).textContent;
  return { ...state, choose, chooseFile, now, message };
}

describe('MIDI ファイルを開くのをやめる', () => {
  it('打楽器だけのファイルを選んでも、開いていた MIDI の曲が残る', async () => {
    const p = await open();
    await p.choose('first.mid', FIRST);
    p.S.cue = 2;
    const before = p.now();
    await p.choose('drums.mid', DRUMS_ONLY);
    expect(p.now()).toStrictEqual(before);
    expect(p.S.M).toBe(before.midi);
    expect(p.message()).toBe('打楽器のほかに音がないため、コードを推定できません。');
  });

  it.each([
    [
      'MIDI ファイルではないファイル',
      new TextEncoder().encode('not a midi file, just text'),
      'MIDI ファイルではありません',
    ],
    ['途中で切れたファイル', FIRST.slice(0, FIRST.length - 3), 'ファイルが途中で切れています'],
  ])('%sを選ぶと、読めない理由を添えて知らせ、開いていた曲が残る', async (_, data, why) => {
    const p = await open();
    await p.choose('first.mid', FIRST);
    const before = p.now();
    await p.choose('bad.mid', data);
    expect(p.message()).toBe(`bad.mid を読み込めませんでした。${why}。`);
    expect(p.now()).toStrictEqual(before);
  });

  it('SmfError 以外の例外（読み出しの失敗など）では、英語の文を出さず、ファイル名だけで知らせ、曲が残る', async () => {
    const p = await open();
    await p.choose('first.mid', FIRST);
    const before = p.now();
    await p.chooseFile({
      name: 'bad.mid',
      arrayBuffer: async () => {
        throw new TypeError('Cannot read properties of undefined');
      },
    });
    expect(p.message()).toBe('bad.mid を読み込めませんでした。');
    expect(p.now()).toStrictEqual(before);
  });

  it('確認の窓をキャンセルすると、開いていた MIDI の曲と弾き始める位置が残る', async () => {
    const p = await open();
    await p.choose('first.mid', FIRST);
    p.S.cue = 2;
    /* 曲の名前を変えると、保存していない変更になる */
    p.S.dirty = true;
    const before = p.now();
    answer = false;
    await p.choose('second.mid', SECOND);
    expect(p.S.M).toBe(before.midi);
    expect(p.now()).toStrictEqual(before);
  });

  it('確認の窓をキャンセルすると、手で作った曲と選んでいる和音が残る', async () => {
    const p = await open();
    p.S.dirty = true;
    p.S.sel = 5;
    p.S.cue = 5;
    const before = p.now();
    answer = false;
    await p.choose('second.mid', SECOND);
    expect(p.now()).toStrictEqual(before);
  });

  it('確認の窓で開くと、選んだ曲に入れ替わる', async () => {
    const p = await open();
    await p.choose('first.mid', FIRST);
    p.S.dirty = true;
    await p.choose('second.mid', SECOND);
    expect(p.S.M?.m.name).toBe('second');
    expect(p.S.song.name).toBe('second');
    expect(p.S.entries).toHaveLength(p.S.song.chords.length);
    expect(p.S.song.chords.length).toBeGreaterThan(0);
  });
});
