import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { drawGraph, type GraphFig, readCols } from '../src/tools/tide/fig';
import { type CanvasText, overlaps, texts } from './helpers/canvas-text';
import { canvas, installDom, pin, resetLog, unpin } from './snapshot/support';

const H = 3600000,
  X0 = Date.UTC(2026, 0, 1) - 9 * H;
/** 時刻 at [時] に、潮位 v の満潮か干潮がある 1 日 */
const day = (ex: [number, number, boolean][]): GraphFig => ({
  span: 'day',
  x0: X0,
  x1: X0 + 24 * H,
  curve: [
    [X0, 0],
    [X0 + 24 * H, 0],
  ],
  ex: ex.map(([at, v, hi]) => ({ ms: X0 + at * H, v, hi })),
  marks: [],
  t: X0 - H,
  now: X0 - H,
  v: 0,
});

describe('1 日の潮位のグラフ', () => {
  beforeAll(() => {
    installDom();
    pin();
    readCols(document.documentElement);
  });
  afterAll(unpin);
  beforeEach(resetLog);
  /** 満潮・干潮の時刻と、縦軸・横軸の数字 */
  const split = (): { times: CanvasText[]; axis: CanvasText[] } => {
    const all = texts();
    return { times: all.filter((t) => /^\d+:\d\d$/.test(t.s)), axis: all.filter((t) => !/^\d+:\d\d$/.test(t.s)) };
  };

  it('一番低い干潮の時刻が、横軸の目盛りに重ならない', () => {
    /* 幅 360・412・600・1280 の画面での図の大きさ。縦横の比は 10:9 と 4:3 */
    for (const [w, h] of [
      [296, 266],
      [348, 313],
      [536, 402],
      [600, 450],
    ])
      for (const at of [6, 12, 18]) {
        resetLog();
        drawGraph(canvas(w, h), day([[at, -30.96, false]]));
        const { times, axis } = split();
        expect(times).toHaveLength(1);
        expect(axis.length).toBeGreaterThan(5);
        for (const a of axis) expect(overlaps(times[0], a), `${w}×${h} ${at} 時 ${a.s}`).toBe(false);
      }
  });

  it('0 時と 24 時の近くの時刻が、図の外や縦軸の数字にはみ出さない', () => {
    drawGraph(
      canvas(296, 266),
      day([
        [0.02, 40, true],
        [23.98, -20, false],
      ]),
    );
    const { times, axis } = split();
    expect(times.map((t) => t.s)).toEqual(['0:01', '23:58']);
    for (const t of times) {
      expect(t.r).toBeLessThanOrEqual(296);
      for (const a of axis) expect(overlaps(t, a), `${t.s} と ${a.s}`).toBe(false);
    }
  });
});
