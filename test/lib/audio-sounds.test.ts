import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREDITS } from '../../src/lib/audio/sound-credits';
import { SOUNDS, soundOf, soundUrl } from '../../src/lib/audio/sounds';

describe('録音素材', () => {
  it('録音のファイルがそろっている', () => {
    for (const s of SOUNDS) expect(existsSync(`public/spatial-audio/${s.id}.mp3`), s.id).toBe(true);
  });
  it('どの録音にも出典がある', () => {
    expect(CREDITS.map((c) => c.id).sort()).toEqual(SOUNDS.map((s) => s.id).sort());
  });
  it('id は重ならない', () => {
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(SOUNDS.length);
  });
  it('soundOf は知らない id なら先頭の録音を返す', () => {
    expect(soundOf('bell').id).toBe('bell');
    expect(soundOf('xxx')).toBe(SOUNDS[0]);
  });
  it('soundUrl は base の下の spatial-audio/<id>.mp3', () => {
    expect(soundUrl('bell')).toBe(`${import.meta.env.BASE_URL}spatial-audio/bell.mp3`);
  });
});
