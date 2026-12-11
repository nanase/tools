import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AudioFileOpts } from '../../src/lib/audio-input/audio-file';
import { bindListenFile } from '../../src/lib/audio-input/listen-file';
import { fakeElement } from '../helpers/fake-element';

/* 読み込みは、渡された設定を控えるだけの代わりにする */
const { bound } = vi.hoisted(() => ({ bound: [] as unknown[] }));
vi.mock('../../src/lib/audio-input/audio-file', () => ({ bindAudioFile: (o: unknown) => bound.push(o) }));

afterEach(() => {
  bound.length = 0;
  vi.unstubAllGlobals();
});

/** つないで、読み込めたあとの動きを起こせるようにする */
function bind(isFile: boolean) {
  const click = vi.fn(),
    reload = vi.fn(),
    asked: string[] = [];
  vi.stubGlobal('document', {
    querySelector: (s: string) => {
      asked.push(s);
      const el = fakeElement();
      el.click = click;
      return el;
    },
  });
  bindListenFile({ max: 10, context: () => null, take: () => {}, isFile: () => isFile, reload });
  (bound[0] as AudioFileOpts).onLoad();
  return { click, reload, asked };
}

describe('bindListenFile', () => {
  it('ファイル以外の入力で読めたら、入力の選択をファイルにする', () => {
    const r = bind(false);
    expect(r.asked.at(-1)).toBe('#ls-src button[data-v="file"]');
    expect(r.click).toHaveBeenCalledTimes(1);
    expect(r.reload).not.toHaveBeenCalled();
  });
  it('ファイルを選んでいる間に読めたら、そのまま音源を替える', () => {
    const r = bind(true);
    expect(r.click).not.toHaveBeenCalled();
    expect(r.reload).toHaveBeenCalledTimes(1);
  });
});
