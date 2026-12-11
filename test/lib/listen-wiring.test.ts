/**
 * 聴き比べのページ（PCM・ADPCM・MP3）が、再生の枠とファイルの入力の配線を手書きに戻していないかを、ソースで調べる
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (id: string) => readFileSync(new URL(`../../src/tools/${id}/client.ts`, import.meta.url), 'utf8');

describe.each(['pcm', 'adpcm', 'mp3'])('%s の配線', (id) => {
  const s = source(id);
  it('再生の枠は DeckPanel がつなぐ', () => {
    expect(s).toContain('new DeckPanel(');
    expect(s).not.toMatch(/#ls-(pp|keys|wv|wc|ph|tm)\b/);
  });
  it('ファイルの入力の要素は、ページで引かない', () => {
    expect(s).not.toMatch(/#ls-file|bindAudioFile/);
  });
});
