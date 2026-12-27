import { describe, expect, it } from 'vitest';
import {
  centerScroll,
  DRAG,
  fitHeight,
  isDrag,
  lastOnly,
  MouseDrag,
  nearestStop,
  PEEK,
  refocus,
  stepScroll,
} from '../../src/lib/ui/how-steps';

/* 「しくみ」パネルの段の計算（lib/ui/how-steps.ts）。段は幅 600、工程は幅 244・間 20 で、左端の工程から 264 ずつ並ぶ */
const ROW = { start: 100, size: 600 };
/** スクロール位置 pos のとき、i 番目の工程の画面上の位置 */
const stepAt = (i: number, pos: number) => ({ start: ROW.start + 6 + i * 264 - pos, size: 244 });
/** 7 工程の段のスクロールの上限 */
const LIMIT = 6 + 7 * 244 + 6 * 20 + 6 - 600;

describe('工程を段の中央へ送る位置', () => {
  it('中ほどの工程は、工程の中央が段の中央に来る位置', () => {
    const p = centerScroll(0, ROW, stepAt(3, 0), LIMIT);
    const s = stepAt(3, p);
    expect(s.start + s.size / 2).toBeCloseTo(ROW.start + ROW.size / 2);
  });

  it('いまのスクロール位置によらず同じ位置になる', () => {
    expect(centerScroll(200, ROW, stepAt(3, 200), LIMIT)).toBeCloseTo(centerScroll(0, ROW, stepAt(3, 0), LIMIT));
  });

  it('両端の工程はスクロールの端で止まる', () => {
    expect(centerScroll(300, ROW, stepAt(0, 300), LIMIT)).toBe(0);
    expect(centerScroll(0, ROW, stepAt(6, 0), LIMIT)).toBe(LIMIT);
  });

  it('縦の段でも同じ式で求まる', () => {
    expect(centerScroll(0, { start: 0, size: 400 }, { start: 300, size: 100 }, 1000)).toBe(150);
  });
});

describe('矢印で隣の工程へ送る位置', () => {
  const stops = [0, 220, 484, 748, LIMIT];
  const min = 244 * 0.4;

  it('次へは、いまの位置より先の最初の止まる位置', () => {
    expect(stepScroll(stops, 0, min, 1, LIMIT)).toBe(220);
    expect(stepScroll(stops, 220, min, 1, LIMIT)).toBe(484);
  });

  it('前へは、いまの位置より手前の最初の止まる位置', () => {
    expect(stepScroll(stops, 484, min, -1, LIMIT)).toBe(220);
    expect(stepScroll(stops, 220, min, -1, LIMIT)).toBe(0);
  });

  it('近すぎる止まる位置は飛ばし、同じ工程に留まらない', () => {
    expect(stepScroll(stops, 200, min, 1, LIMIT)).toBe(484);
    expect(stepScroll(stops, 240, min, -1, LIMIT)).toBe(0);
  });

  it('先に止まる位置が無ければ端まで送る', () => {
    expect(stepScroll([0, 220], 220, min, 1, 500)).toBe(500);
    expect(stepScroll([220, 484], 220, min, -1, 500)).toBe(0);
  });

  it('止まる位置の並びの順によらない', () => {
    expect(stepScroll([484, 0, 220], 0, min, 1, LIMIT)).toBe(220);
  });
});

describe('引いたあとに寄せる位置', () => {
  it('いちばん近い止まる位置', () => {
    expect(nearestStop([0, 220, 484], 300)).toBe(220);
    expect(nearestStop([0, 220, 484], 400)).toBe(484);
    expect(nearestStop([0, 220, 484], -10)).toBe(0);
  });
});

describe('ドラッグとクリックの見分け', () => {
  it(`${DRAG}px 未満の動きは押したとみなす`, () => {
    expect(isDrag(0, 0)).toBe(false);
    expect(isDrag(3, 3)).toBe(false);
    expect(isDrag(DRAG - 0.1, 0)).toBe(false);
  });

  it(`${DRAG}px 以上動けば、向きによらず引いたとみなす`, () => {
    expect(isDrag(DRAG, 0)).toBe(true);
    expect(isDrag(0, -DRAG)).toBe(true);
    expect(isDrag(4, 4)).toBe(true);
  });
});

describe('縦の段の高さ', () => {
  it('工程が 3 つ見えて、4 つめが 3 割のぞく', () => {
    expect(PEEK).toBe(0.3);
    expect(fitHeight([10, 130, 250, 370, 490], 100, 6)).toBe(370 - 10 + 30 + 6);
  });

  it('工程が 4 つ未満なら高さを決めない', () => {
    expect(fitHeight([10, 130, 250], 100, 6)).toBeNull();
  });
});

describe('マウスで引く操作', () => {
  /** 左のボタンを押している間の PointerEvent.buttons */
  const L = 1;

  it('押した指のイベントだけを見る', () => {
    const d = new MouseDrag();
    d.down(1, 100, 50, 0);
    expect(d.move(2, 300, 50, L, false)).toEqual({ t: 'skip' });
    expect(d.own(2)).toBe(false);
    expect(d.own(1)).toBe(true);
  });

  it('押していなければ何もしない', () => {
    expect(new MouseDrag().move(1, 300, 50, L, false)).toEqual({ t: 'skip' });
  });

  it(`${DRAG}px 動くまでは押しただけで、越えたら引き始め、そのあとは引き続ける`, () => {
    const d = new MouseDrag();
    d.down(1, 100, 50, 40);
    expect(d.move(1, 97, 51, L, false)).toEqual({ t: 'press' });
    expect(d.move(1, 80, 50, L, false)).toEqual({ t: 'drag', pos: 60, first: true });
    expect(d.move(1, 98, 50, L, false)).toEqual({ t: 'drag', pos: 42, first: false });
    expect(d.end()).toBe(true);
  });

  it('縦の段では縦の動きでスクロールする', () => {
    const d = new MouseDrag();
    d.down(1, 100, 50, 40);
    expect(d.move(1, 100, 20, L, true)).toEqual({ t: 'drag', pos: 70, first: true });
  });

  it('段の外で離して戻ってきたら（ボタンが離れていたら）終える', () => {
    const d = new MouseDrag();
    d.down(1, 100, 50, 0);
    expect(d.move(1, 140, 50, 0, false)).toEqual({ t: 'end' });
    expect(d.end()).toBe(false);
    expect(d.active).toBe(false);
    expect(d.move(1, 160, 50, L, false)).toEqual({ t: 'skip' });
  });

  it('押しただけで離せば、引いたことにしない', () => {
    const d = new MouseDrag();
    d.down(1, 100, 50, 0);
    d.move(1, 102, 50, L, false);
    expect(d.end()).toBe(false);
  });

  it('もう一度押すと前の引いた状態を残さない', () => {
    const d = new MouseDrag();
    d.down(1, 100, 50, 0);
    d.move(1, 150, 50, L, false);
    d.down(1, 100, 50, 0);
    expect(d.move(1, 101, 50, L, false)).toEqual({ t: 'press' });
  });
});

describe('前の操作の後始末', () => {
  it('次の操作を始めたら、前の操作の後始末はしない', () => {
    const turn = lastOnly();
    const log: string[] = [];
    const a = turn(() => log.push('a'));
    const b = turn(() => log.push('b'));
    a();
    b();
    expect(log).toEqual(['b']);
  });

  it('次の操作が無ければ後始末をする', () => {
    const turn = lastOnly();
    let n = 0;
    turn(() => n++)();
    expect(n).toBe(1);
  });
});

describe('矢印が消えたときのフォーカス', () => {
  it('フォーカスのある矢印が消えたら、反対の矢印へ移す', () => {
    expect(refocus('next', true, false)).toBe('prev');
    expect(refocus('prev', false, true)).toBe('next');
  });

  it('反対の矢印も無ければ段へ移す', () => {
    expect(refocus('next', false, false)).toBe('row');
    expect(refocus('prev', false, false)).toBe('row');
  });

  it('矢印が残るか、矢印にフォーカスが無ければ移さない', () => {
    expect(refocus('next', false, true)).toBeNull();
    expect(refocus(null, false, false)).toBeNull();
  });
});
