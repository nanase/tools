import { describe, expect, it, vi } from 'vitest';
import type { Deck } from '../../src/lib/audio/deck';
import { PlayOnPick } from '../../src/lib/audio/play-on-pick';

/** 鳴らし始めと resume の回数を数える Deck の代わり */
function fake(playing = false) {
  const resume = vi.fn(async () => {}),
    play = vi.fn(async () => {}),
    deck = { playing, play, pauses: 0, ctx: () => ({ resume }) };
  return { deck, play, resume, later: new PlayOnPick(deck as unknown as Deck) };
}
const user = { isTrusted: true } as Event;

describe('PlayOnPick', () => {
  it('止まっている間の操作で、すぐに鳴らす', () => {
    const f = fake();
    expect(f.later.pick(user)).toBe(false);
    expect(f.play).toHaveBeenCalledTimes(1);
  });
  it('鳴っている間と、スクリプトからの操作では何もしない', () => {
    const on = fake(true),
      off = fake();
    expect(on.later.pick(user, true)).toBe(false);
    expect(off.later.pick({ isTrusted: false } as Event, true)).toBe(false);
    on.later.ready();
    off.later.ready();
    expect(on.play).not.toHaveBeenCalled();
    expect(off.play).not.toHaveBeenCalled();
  });
  it('予約すると操作の中で resume し、音がそろってから 1 回だけ鳴らす', () => {
    const f = fake();
    expect(f.later.pick(user, true)).toBe(true);
    expect(f.resume).toHaveBeenCalledTimes(1);
    expect(f.play).not.toHaveBeenCalled();
    f.later.ready();
    f.later.ready();
    expect(f.play).toHaveBeenCalledTimes(1);
  });
  it('予約を解くと、音がそろっても鳴らさない', () => {
    const f = fake();
    f.later.pick(user, true);
    f.later.cancel();
    f.later.ready();
    expect(f.play).not.toHaveBeenCalled();
  });
  it('予約の後に鳴らし始めていれば、重ねて鳴らさない', () => {
    const f = fake();
    f.later.pick(user, true);
    f.deck.playing = true;
    f.later.ready();
    expect(f.play).not.toHaveBeenCalled();
  });
  it('予約の後に再生を止める操作があれば、音がそろっても鳴らさない', () => {
    const f = fake();
    f.later.pick(user, true);
    f.deck.pauses++;
    f.later.ready();
    expect(f.play).not.toHaveBeenCalled();
  });
});
