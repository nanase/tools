import { describe, expect, it } from 'vitest';
import { Song } from '../scripts/fm-songs/lib';
import { OFF, ON, parseSmf } from '../src/lib/music/smf';

const IDS = ['jazz', 'bossa', 'baroque', 'rock', 'funk', 'techno', 'ballad', 'celtic'];

interface Note {
  b: number;
  /** 書いた長さで離す拍と、実際に音が切れる拍 */
  own: number;
  act: number;
}
/** 鳴ってすぐ消える音。音源は離す知らせで同じ高さの音をすべて離すので、前の音の離す知らせが後の音も切ることがある */
function lost(bytes: Uint8Array): Note[] {
  const all: Note[] = [],
    own = new Map<string, Note[]>(),
    held = new Map<string, Note[]>();
  for (const e of parseSmf(bytes).ev) {
    if (e.ch === 9) continue;
    const k = `${e.ch}:${e.a}`;
    if (e.k === ON) {
      const n = { b: e.b, own: 0, act: 0 };
      all.push(n);
      own.set(k, [...(own.get(k) ?? []), n]);
      held.set(k, [...(held.get(k) ?? []), n]);
    } else if (e.k === OFF) {
      const n = own.get(k)?.shift();
      if (n) n.own = e.b;
      for (const h of held.get(k) ?? []) h.act = e.b;
      held.set(k, []);
    }
  }
  return all.filter((n) => n.act - n.b < (n.own - n.b) * 0.4);
}

describe('FMシンセサイザの同梱曲', () => {
  it('同じ高さの次の音の前に音を離し、ほぼ同時の音は切らない', () => {
    const s = new Song('test', 120);
    s.part('a', 0, 0).note(0, 1.1, 60, 100).note(1, 1, 60, 100).note(4, 1, 64, 100).note(4.01, 1, 64, 100);
    const ev = parseSmf(s.bytes()).ev.filter((e) => e.k === OFF);
    expect(ev.map((e) => [e.a, Number(e.b.toFixed(1))])).toEqual([
      [60, 1],
      [60, 2],
      [64, 5],
      [64, 5],
    ]);
    expect(ev[0].b).toBeLessThan(1);
    expect(lost(s.bytes())).toEqual([]);
  });
  it.each(IDS)('%s に、鳴ってすぐ消える音がない', async (id) => {
    const { default: build } = (await import(`../scripts/fm-songs/${id}.ts`)) as { default: () => Uint8Array };
    expect(lost(build())).toEqual([]);
  });
});
