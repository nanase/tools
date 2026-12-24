import { describe, expect, it } from 'vitest';
import { Reverb, ROOMS, reverbSpec } from '../../src/lib/audio/reverb';
import { roomTail, tailKey } from '../../src/lib/audio/room-tail';

const FS = 16000;
const run = (v: string, dist: number): [Float32Array, Float32Array] => {
  const room = ROOMS.find((r) => r.v === v);
  if (!room) throw new Error(v);
  const job = roomTail(FS, reverbSpec(room, dist));
  for (;;) {
    const s = job.next();
    if (s.done) return s.value;
  }
};

describe('部屋の残響の応答', () => {
  it('直接音を足して大きさを掛けると、Reverb の出力と同じになる', () => {
    const room = ROOMS[1],
      spec = reverbSpec(room, 3),
      [L, R] = run(room.v, 3),
      l = new Float32Array(L.length),
      r = new Float32Array(L.length),
      rv = new Reverb(FS);
    rv.set(spec);
    l[0] = r[0] = 1;
    rv.process(l, r, 0, l.length);
    expect(l[0]).toBeCloseTo(spec.norm, 6);
    for (let i = 1; i < l.length; i += 7) {
      expect(L[i] * spec.norm * spec.wet).toBeCloseTo(l[i], 6);
      expect(R[i] * spec.norm * spec.wet).toBeCloseTo(r[i], 6);
    }
  });
  it('聴く位置だけが違えば同じ応答を使い、部屋が違えば作り直す', () => {
    const [a, b] = ROOMS.filter((r) => r.v !== 'off');
    expect(tailKey(reverbSpec(a, 1))).toBe(tailKey(reverbSpec(a, 9)));
    expect(tailKey(reverbSpec(a, 1))).not.toBe(tailKey(reverbSpec(b, 1)));
  });
  it('長い残響も 6 秒までに収める', () => {
    expect(run('church', 1)[0].length).toBeLessThanOrEqual(6 * FS);
  });
});
