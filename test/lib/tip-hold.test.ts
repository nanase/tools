import { describe, expect, it } from 'vitest';
import { TipHold } from '../../src/lib/ui/tip-hold';

/* 指で押し続けてアイコンのボタンの名前を出す操作（bubble.ts の initTips）。src/lib/ui/tip-hold.ts */
describe('名前を出す長押し', () => {
  it('押し続けて名前を出したら、離したあとの click を 1 回だけ止める', () => {
    const h = new TipHold();
    h.press(10, 10);
    expect(h.due()).toBe(true);
    expect(h.lift(1000)).toBe(true);
    expect(h.click(1050)).toBe(true);
    /* 次の click は止めない */
    expect(h.click(1100)).toBe(false);
  });

  it('名前を出す前に離した click は止めない', () => {
    const h = new TipHold();
    h.press(10, 10);
    expect(h.lift(1000)).toBe(false);
    expect(h.click(1010)).toBe(false);
  });

  it('動かしたら名前を出さず、click も止めない', () => {
    const h = new TipHold();
    h.press(10, 10);
    expect(h.move(14, 14)).toBe(false);
    expect(h.move(30, 10)).toBe(true);
    expect(h.due()).toBe(false);
    expect(h.lift(1000)).toBe(false);
    expect(h.click(1010)).toBe(false);
  });

  it('名前を出したあとは指が少し動いても出したまま', () => {
    const h = new TipHold();
    h.press(10, 10);
    h.due();
    expect(h.move(40, 10)).toBe(false);
    expect(h.lift(1000)).toBe(true);
  });

  it('ブラウザが click を出さなかったときは、しばらくあとの click を止めない', () => {
    const h = new TipHold();
    h.press(0, 0);
    h.due();
    h.lift(1000);
    expect(h.click(3000)).toBe(false);
  });

  it('取り消された押し方（スクロールが始まったなど）では click を止めない', () => {
    const h = new TipHold();
    h.press(0, 0);
    h.due();
    expect(h.cancel()).toBe(true);
    expect(h.click(10)).toBe(false);
  });
});
