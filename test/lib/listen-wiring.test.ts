/**
 * 聴き比べのページが、再生のパネル・ファイルの入力・鳴らし始めの予約を手書きに戻していないかを、ソースで調べる
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (id: string) => readFileSync(new URL(`../../src/tools/${id}/client.ts`, import.meta.url), 'utf8');

describe.each(['pcm', 'adpcm', 'mp3'])('%s の配線', (id) => {
  const s = source(id);
  it('再生のパネルは DeckPanel がつなぐ', () => {
    expect(s).toContain('new DeckPanel(');
    expect(s).not.toMatch(/#ls-(pp|keys|wv|wc|ph|tm)\b/);
  });
  it('ファイルの入力の要素は、ページで引かない', () => {
    expect(s).not.toMatch(/#ls-file|bindAudioFile/);
  });
});

describe.each(['pcm', 'mp3', 'wavelet-denoise'])('%s の鳴らし始めの予約', (id) => {
  it('PlayOnPick に任せる', () => {
    const s = source(id);
    expect(s).toContain('new PlayOnPick(');
    expect(s).not.toMatch(/pickAct|startNext/);
  });
});
