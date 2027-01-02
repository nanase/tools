import { describe, expect, it } from 'vitest';
import { partsOf } from '../src/lib/music/midi-file';
import { parseSmf } from '../src/lib/music/smf';
import { fileSong } from '../src/tools/piano/file';
import { type Piece, playEvents, voicing } from '../src/tools/piano/score';
import { hammerSpeed } from '../src/tools/piano/velocity';
import { smfBytes } from './smf-bytes';

const song = (pedal: boolean) =>
  parseSmf(
    smfBytes(0, 480, [
      [
        ...(pedal ? [[0, 0xb0, 64, 127]] : []),
        [0, 0x90, 48, 70],
        [0, 0x90, 72, 100],
        [960, 0x80, 48, 0],
        [0, 0x80, 72, 0],
        ...(pedal ? [[0, 0xb0, 64, 0]] : []),
      ],
    ]),
  );

describe('ピアノの MIDI ファイル', () => {
  it('1 パートなら C4 で右手と左手に分け、ベロシティを残す', () => {
    const smf = song(false),
      { piece, data } = fileSong(smf, partsOf(smf), 0, 'a.mid');
    expect(data.notes.map((x) => [x.n, x.h, x.v])).toEqual([
      [48, 1, 70],
      [72, 0, 100],
    ]);
    expect(piece.v).toBe('file');
    expect(piece.name).toBe('a.mid');
    expect(piece.bpm).toBe(120);
    expect(data.pedal).toBeUndefined();
  });
  it('CC 64 をペダルの記録にする', () => {
    const smf = song(true),
      { data } = fileSong(smf, partsOf(smf), 0, 'a.mid');
    expect(data.pedal).toEqual([
      [0, 1],
      [2, 0],
    ]);
  });
  it('移す幅を足し、外れた音は寄せる', () => {
    const smf = song(false),
      { data } = fileSong(smf, partsOf(smf), 48, 'a.mid');
    expect(data.notes.map((x) => x.n)).toEqual([96, 108]);
  });
});

describe('MIDI ファイルの曲の打鍵の速さ', () => {
  /** 和音を 2 つ並べたファイル。vs はその 6 音のベロシティ */
  const chords = (vs: readonly number[]) => {
      const smf = parseSmf(
        smfBytes(0, 480, [
          [
            ...[48, 64, 72].map((n, i) => [0, 0x90, n, vs[i]]),
            ...[48, 64, 72].map((n, i) => [i ? 0 : 480, 0x80, n, 0]),
            ...[50, 65, 74].map((n, i) => [0, 0x90, n, vs[3 + i]]),
            ...[50, 65, 74].map((n, i) => [i ? 0 : 480, 0x80, n, 0]),
          ],
        ]),
      );
      return fileSong(smf, partsOf(smf), 0, 'a.mid');
    },
    hits = (p: Piece, notes: Parameters<typeof playEvents>[1]) =>
      playEvents(p, notes, 2.5, 'off').flatMap((e) => (e.type === 'on' ? [e] : []));

  it('ベロシティから決まる速さに、声部の強さと ±8 % のばらつきを掛ける', () => {
    const { piece, data } = chords([40, 64, 100, 80, 80, 127]),
      vo = voicing(data.notes);
    for (const e of hits(piece, data.notes)) {
      const r = e.v / (hammerSpeed(data.notes[e.i].v ?? 0) * vo[e.i]);
      expect(r).toBeGreaterThan(0.9199);
      expect(r).toBeLessThan(1.0801);
    }
  });
  it('ベロシティがすべて同じなら、値によらず同じ速さにする', () => {
    const v = (vel: number) => {
      const { piece, data } = chords(Array.from({ length: 6 }, () => vel));
      return hits(piece, data.notes).map((e) => e.v);
    };
    expect(v(40)).toEqual(v(110));
    expect(v(64)[2]).toBeGreaterThan(v(64)[1]);
  });
  it('打つ時刻のゆらぎは、ベロシティで変わらない', () => {
    const jit = (vs: readonly number[]) => {
      const { piece, data } = chords(vs);
      return hits(piece, data.notes).map((e) => e.jit);
    };
    expect(jit([40, 64, 100, 80, 80, 127])).toEqual(jit([64, 64, 64, 64, 64, 64]));
  });
});
