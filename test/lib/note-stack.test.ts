import { describe, expect, it } from 'vitest';
import { NoteStack } from '../../src/lib/music/note-stack';

describe('MIDI で押している鍵の積み', () => {
  it('1 つだけ押して離すと、すべて離した扱いになる', () => {
    const s = new NoteStack();
    s.push(60);
    expect(s.held).toBe(true);
    expect(s.release(60)).toEqual({ kind: 'empty' });
    expect(s.held).toBe(false);
  });

  it('押していない鍵を離しても何も起きない', () => {
    const s = new NoteStack();
    s.push(60);
    expect(s.release(61)).toEqual({ kind: 'none' });
    expect(s.held).toBe(true);
  });

  it('いちばん新しい鍵を離すと、まだ押している最後の鍵へ戻る', () => {
    const s = new NoteStack();
    for (const n of [60, 64, 67]) s.push(n);
    expect(s.release(67)).toEqual({ kind: 'back', n: 64 });
    expect(s.release(64)).toEqual({ kind: 'back', n: 60 });
    expect(s.release(60)).toEqual({ kind: 'empty' });
  });

  it('古い鍵を先に離しても、鳴っている音はそのまま', () => {
    const s = new NoteStack();
    for (const n of [60, 64, 67]) s.push(n);
    expect(s.release(60)).toEqual({ kind: 'keep' });
    expect(s.release(64)).toEqual({ kind: 'keep' });
    expect(s.release(67)).toEqual({ kind: 'empty' });
  });

  it('押している鍵をもう一度押すと、いちばん新しい鍵になる', () => {
    const s = new NoteStack();
    for (const n of [60, 64, 60]) s.push(n);
    expect(s.release(60)).toEqual({ kind: 'back', n: 64 });
    expect(s.release(64)).toEqual({ kind: 'empty' });
  });
});
