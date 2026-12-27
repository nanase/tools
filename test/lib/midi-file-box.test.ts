/** MIDI ファイルのパネル（MidiFileBox）の、ファイルを読めなかったときのメッセージ。画面の部品はモックにする */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeElement } from '../helpers/fake-element';

vi.mock('../../src/lib/ui/dom', async () => ({
  $: (await import('../helpers/fake-page')).fakeDom().$,
  svgEl: () => fakeElement(),
}));

afterEach(() => vi.unstubAllGlobals());

async function open(arrayBuffer: () => Promise<ArrayBuffer>) {
  vi.stubGlobal('document', { createElement: () => fakeElement() });
  const { MidiFileBox } = await import('../../src/lib/music/midi-file-box');
  const { $ } = await import('../../src/lib/ui/dom');
  const said: string[] = [];
  new MidiFileBox(fakeElement() as unknown as HTMLSelectElement, {
    pick: 'one',
    inst: 'x',
    range: () => [0, 127],
    defaults: () => new Map(),
    changed: () => {},
    say: (m) => said.push(m),
  });
  const input = $('#mf-in') as unknown as { files: unknown; value: string; fire: (t: string) => void };
  input.files = [{ name: 'a.mid', arrayBuffer }];
  input.fire('change');
  await new Promise((ok) => setTimeout(ok));
  return said;
}

describe('MIDI ファイルのパネルで、ファイルを読めなかったときのメッセージ', () => {
  it('MIDI ファイルではないときは、読めない理由を添える', async () => {
    const said = await open(async () => new TextEncoder().encode('not a midi file, just text').buffer as ArrayBuffer);
    expect(said).toEqual(['a.mid を読み込めませんでした。MIDI ファイルではありません。']);
  });
  it('読み出しの失敗などの英語の文は出さない', async () => {
    const said = await open(async () => {
      throw new TypeError('Cannot read properties of undefined');
    });
    expect(said).toEqual(['a.mid を読み込めませんでした。']);
  });
});
