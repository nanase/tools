/** 叩いて鳴らす楽器の曲の演奏（lib/music/struck-player.ts） */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StruckPlayer, type StruckSong } from '../../src/lib/music/struck-player';
import { evenLine } from '../../src/lib/music/transport';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const bpm = 144,
  song: StruckSong = {
    bpm,
    notes: Array.from({ length: 64 }, (_, i) => ({ t: i / 2, d: 0.5, n: 60 + (i % 12), v: 1 })),
    line: evenLine({ bar: 4, pickup: 0, end: 32, sec: (b) => (60 * b) / bpm }),
  };

describe('曲の演奏', () => {
  it('テンポを何度替えても、演奏の位置は戻らず、音を飛ばさない', () => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { hidden: false });
    let now = 10;
    const hits: number[] = [],
      p = new StruckPlayer({ now: () => now, strike: (n) => hits.push(n.t), ended: () => undefined });
    p.start(song, 0, 1);
    /* 最初の間にいる間も、弾き始めた拍より前を指さない */
    expect(p.pos).toBe(0);
    now += 3;
    p.pump();
    const was = p.pos;
    hits.length = 0;
    for (let k = 1; k <= 20; k++) p.retime(1 + k / 100);
    expect(p.pos).toBeCloseTo(was, 9);
    expect(hits[0]).toBe(song.notes.find((n) => n.t >= was)?.t);
    p.stop();
  });
});
