import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ease, type MoveOpt, Tweener, type TweenMap } from '../../src/lib/algo/tweener';
import { fakeCanvas } from '../helpers/fake-canvas';

/** 1 回の描画を模す。begin のあとに目標を渡し、位置を返す */
function draw(tw: Tweener, pos: TweenMap, now: number, tx: number, ty: number, opt: MoveOpt = {}) {
  tw.begin({ now, rate: 2, snap: false });
  const p = tw.move(pos, 'a', tx, ty, opt);
  return { x: p.x, y: p.y, moving: tw.moving };
}

describe('ease', () => {
  it('両端は 0 と 1、中央は 0.5 で、前半は 3 次、後半は対称', () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBe(0.5);
    expect(ease(0.25)).toBeCloseTo(4 * 0.25 ** 3, 12);
    expect(ease(0.75)).toBeCloseTo(1 - ease(0.25), 12);
  });
});

describe('Tweener.move', () => {
  it('初めて出たものは目標に置き、動いていない', () => {
    const tw = new Tweener();
    const pos: TweenMap = new Map();
    expect(draw(tw, pos, 1000, 10, 20)).toEqual({ x: 10, y: 20, moving: false });
  });

  it('目標が変わると、動く長さをかけて新しい目標へ進み、終われば止まる', () => {
    const tw = new Tweener();
    const pos: TweenMap = new Map();
    draw(tw, pos, 0, 0, 0);
    /* 速さ 2 のとき、動く長さは 760 / 2 = 380 ms */
    const a = draw(tw, pos, 1000, 100, 0);
    expect(a).toEqual({ x: 0, y: 0, moving: true });
    const b = draw(tw, pos, 1190, 100, 0);
    expect(b.x).toBeCloseTo(100 * ease(190 / 380), 12);
    expect(b.moving).toBe(true);
    expect(draw(tw, pos, 1380, 100, 0)).toEqual({ x: 100, y: 0, moving: false });
  });

  it('動く長さは 50 ms 以上、650 ms 以下に収める', () => {
    const pos: TweenMap = new Map();
    const slow = new Tweener();
    slow.begin({ now: 0, rate: 0.5, snap: false });
    slow.move(pos, 'a', 0, 0);
    slow.begin({ now: 1000, rate: 0.5, snap: false });
    slow.move(pos, 'a', 100, 0);
    slow.begin({ now: 1649, rate: 0.5, snap: false });
    expect(slow.move(pos, 'a', 100, 0).x).toBeLessThan(100);
    slow.begin({ now: 1650, rate: 0.5, snap: false });
    expect(slow.move(pos, 'a', 100, 0).x).toBe(100);

    const fast = new Tweener();
    const pos2: TweenMap = new Map();
    fast.begin({ now: 0, rate: 500, snap: false });
    fast.move(pos2, 'a', 0, 0);
    fast.begin({ now: 1000, rate: 500, snap: false });
    fast.move(pos2, 'a', 100, 0);
    fast.begin({ now: 1050, rate: 500, snap: false });
    expect(fast.move(pos2, 'a', 100, 0)).toMatchObject({ x: 100, y: 0 });
  });

  it('max と span で動く長さを変えられる', () => {
    const tw = new Tweener();
    const pos: TweenMap = new Map();
    tw.begin({ now: 0, rate: 1, snap: false, max: 700, span: 780 });
    tw.move(pos, 'a', 0, 0);
    tw.begin({ now: 1000, rate: 1, snap: false, max: 700, span: 780 });
    tw.move(pos, 'a', 100, 0);
    tw.begin({ now: 1699, rate: 1, snap: false, max: 700, span: 780 });
    expect(tw.move(pos, 'a', 100, 0).x).toBeLessThan(100);
    tw.begin({ now: 1700, rate: 1, snap: false, max: 700, span: 780 });
    expect(tw.move(pos, 'a', 100, 0).x).toBe(100);
  });

  it('from の位置から動き出す。先に見つかった方を使う', () => {
    const tw = new Tweener();
    const pos: TweenMap = new Map();
    tw.begin({ now: 0, rate: 2, snap: false });
    tw.move(pos, 'q', 10, 10);
    tw.move(pos, 'k', 50, 50);
    tw.begin({ now: 1000, rate: 2, snap: false });
    const p = tw.move(pos, 'b', 200, 200, { from: ['x', 'q', 'k'] });
    expect(p).toMatchObject({ x: 10, y: 10 });
    expect(tw.moving).toBe(true);
  });

  it('arc があると、道すじが目標の線からふくらみ、終わりで線の上に戻る', () => {
    const tw = new Tweener();
    const pos: TweenMap = new Map();
    draw(tw, pos, 0, 0, 0);
    draw(tw, pos, 1000, 100, 0, { arc: 20 });
    const mid = draw(tw, pos, 1190, 100, 0, { arc: 20 });
    expect(mid.x).toBeCloseTo(50, 9);
    expect(mid.y).toBeCloseTo(20, 9);
    expect(draw(tw, pos, 1380, 100, 0, { arc: 20 })).toEqual({ x: 100, y: 0, moving: false });
  });
});

describe('Tweener.fit', () => {
  beforeEach(() => vi.stubGlobal('devicePixelRatio', 1));
  afterEach(() => vi.unstubAllGlobals());

  /** fit の大きさ（100 x 50、画素比 1）と同じ大きさの canvas。fit しても大きさは変わらない */
  const sized = () => fakeCanvas(100, 50);

  it('大きさが同じで snap でなければ、動かす', () => {
    const tw = new Tweener();
    const pos: TweenMap = new Map();
    const { cv } = sized();
    tw.begin({ now: 0, rate: 2, snap: false });
    tw.fit(cv, 100, 50);
    tw.move(pos, 'a', 0, 0);
    tw.begin({ now: 1000, rate: 2, snap: false });
    tw.fit(cv, 100, 50);
    expect(tw.move(pos, 'a', 100, 0).x).toBe(0);
    expect(tw.moving).toBe(true);
  });

  it('snap なら、動かさずに目標へ置く', () => {
    const tw = new Tweener();
    const pos: TweenMap = new Map();
    const { cv } = sized();
    tw.begin({ now: 0, rate: 2, snap: true });
    tw.fit(cv, 100, 50);
    tw.move(pos, 'a', 0, 0);
    tw.begin({ now: 1000, rate: 2, snap: true });
    tw.fit(cv, 100, 50);
    expect(tw.move(pos, 'a', 100, 0).x).toBe(100);
    expect(tw.moving).toBe(false);
  });

  it('大きさが変わったキャンバスだけ、その回の動きを飛ばす。次の fit で戻る', () => {
    const tw = new Tweener();
    const pos: TweenMap = new Map();
    const same = sized().cv;
    tw.begin({ now: 0, rate: 2, snap: false });
    tw.fit(same, 100, 50);
    tw.move(pos, 'a', 0, 0);
    tw.begin({ now: 1000, rate: 2, snap: false });
    /* 大きさが変わる（fakeCanvas の既定は 300 x 150） */
    tw.fit(fakeCanvas().cv, 100, 50);
    expect(tw.move(pos, 'a', 100, 0).x).toBe(100);
    expect(tw.moving).toBe(false);
    tw.fit(same, 100, 50);
    expect(tw.move(pos, 'b', 0, 0).x).toBe(0);
    tw.begin({ now: 2000, rate: 2, snap: false });
    tw.fit(same, 100, 50);
    tw.move(pos, 'b', 50, 0);
    expect(tw.moving).toBe(true);
  });

  it('2D の文脈を作れなければ null を返す', () => {
    const tw = new Tweener();
    tw.begin({ now: 0, rate: 2, snap: false });
    expect(tw.fit(fakeCanvas(100, 50, true).cv, 100, 50)).toBeNull();
  });
});

describe('Tweener.sweep', () => {
  it('この回で move しなかったキーだけを消す', () => {
    const tw = new Tweener();
    const pos: TweenMap = new Map();
    tw.begin({ now: 0, rate: 2, snap: false });
    tw.move(pos, 'a', 0, 0);
    tw.move(pos, 'b', 0, 0);
    tw.sweep(pos);
    expect([...pos.keys()]).toEqual(['a', 'b']);
    tw.begin({ now: 100, rate: 2, snap: false });
    tw.move(pos, 'a', 0, 0);
    tw.sweep(pos);
    expect([...pos.keys()]).toEqual(['a']);
  });

  it('1 つの回の中で、行ごとに sweep しても、ほかの行のキーは消えない', () => {
    const tw = new Tweener();
    const r1: TweenMap = new Map();
    const r2: TweenMap = new Map();
    tw.begin({ now: 0, rate: 2, snap: false });
    tw.move(r1, 'a', 0, 0);
    tw.sweep(r1);
    tw.move(r2, 'b', 0, 0);
    tw.sweep(r2);
    expect([...r1.keys(), ...r2.keys()]).toEqual(['a', 'b']);
  });
});

describe('Tweener.moving', () => {
  it('回の頭で戻り、図の全部の行で共有する', () => {
    const tw = new Tweener();
    const r1: TweenMap = new Map();
    const r2: TweenMap = new Map();
    tw.begin({ now: 0, rate: 2, snap: false });
    tw.move(r1, 'a', 0, 0);
    tw.move(r2, 'a', 0, 0);
    tw.begin({ now: 1000, rate: 2, snap: false });
    tw.move(r1, 'a', 100, 0);
    tw.move(r2, 'a', 0, 0);
    expect(tw.moving).toBe(true);
    tw.begin({ now: 1000, rate: 2, snap: false });
    expect(tw.moving).toBe(false);
  });
});
