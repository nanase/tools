import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acoustics, ROOM_OFF_NOTE, reverbSpec, roomOf } from '../../src/lib/audio/reverb';
import { ampDb } from '../../src/lib/num/db';
import { minus, ro } from '../../src/lib/num/format';

/** 部屋の選択（Choice）の代わり。選んでいる値と、押したときに呼ぶ関数だけを持つ */
const { FakeChoice } = vi.hoisted(() => {
  class FakeChoice {
    static last: FakeChoice;
    value = 'small';
    constructor(
      readonly root: unknown,
      readonly onChange: () => void,
    ) {
      FakeChoice.last = this;
    }
  }
  return { FakeChoice };
});
vi.mock('../../src/lib/ui/choice', () => ({ Choice: FakeChoice }));

/** 読み値の要素の代わり。書いた HTML だけを持つ */
function stubPage() {
  const els = new Map<string, { innerHTML: string }>();
  const get = (s: string) => {
    if (!els.has(s)) els.set(s, { innerHTML: '' });
    return els.get(s);
  };
  vi.stubGlobal('document', { querySelector: get });
  return (id: string) => els.get(id)?.innerHTML;
}

beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function bind(dist: number) {
  const html = stubPage();
  const { bindRoom } = await import('../../src/lib/audio/room-panel');
  const o = { dist: vi.fn(() => dist), setOff: vi.fn(), setRoom: vi.fn() };
  const view = bindRoom(o);
  return { html, o, view };
}

describe('bindRoom', () => {
  it('部屋を選んで呼ぶと、読み値を出し、聴く位置を有効にして、残響の指示を音へ渡す', async () => {
    const { html, o, view } = await bind(8);
    FakeChoice.last.value = 'hall';
    view();
    const r = roomOf('hall'),
      a = acoustics(r);
    expect(html('#r-t')).toBe(ro(a.t60, 's', 3));
    expect(html('#r-th')).toBe(ro(a.t60Hi, 's', 3));
    expect(html('#r-rc')).toBe(ro(a.rc, 'm', 3));
    expect(html('#r-dr')).toBe(`${minus(ampDb(8 / a.rc).toFixed(1))}<span class="u">dB</span>`);
    expect(o.setOff).toHaveBeenCalledWith(false, '');
    expect(o.setRoom).toHaveBeenCalledWith(reverbSpec(r, 8));
  });

  it('部屋なしでは読み値をダッシュにして、聴く位置を無効にし、理由を渡す', async () => {
    const { html, o, view } = await bind(8);
    FakeChoice.last.value = 'off';
    view();
    for (const id of ['#r-t', '#r-th', '#r-rc', '#r-dr']) expect(html(id)).toBe('—');
    expect(o.setOff).toHaveBeenCalledWith(true, ROOM_OFF_NOTE);
    expect(o.setRoom).toHaveBeenCalledWith(reverbSpec(roomOf('off'), 8));
  });

  it('部屋を押したときも同じ更新をする', async () => {
    const { o } = await bind(2);
    FakeChoice.last.value = 'studio';
    FakeChoice.last.onChange();
    expect(o.setRoom).toHaveBeenCalledWith(reverbSpec(roomOf('studio'), 2));
  });

  it('聴く位置は呼ぶたびに読み直す', async () => {
    const { o, view } = await bind(2);
    FakeChoice.last.value = 'church';
    view();
    o.dist.mockReturnValue(15);
    view();
    expect(o.setRoom).toHaveBeenLastCalledWith(reverbSpec(roomOf('church'), 15));
  });

  it('作っただけでは何もしない（ページの最初の呼び出しで更新する）', async () => {
    const { o } = await bind(2);
    expect(o.setOff).not.toHaveBeenCalled();
    expect(o.setRoom).not.toHaveBeenCalled();
  });

  it('部屋の行がなければ例外にする', async () => {
    vi.stubGlobal('document', { querySelector: () => null });
    const { bindRoom } = await import('../../src/lib/audio/room-panel');
    expect(() => bindRoom({ dist: () => 1, setOff: vi.fn(), setRoom: vi.fn() })).toThrow('#p-room');
  });
});
