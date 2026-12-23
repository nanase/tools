import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { drawDrum } from '../src/tools/transmission/drum';
import { drawable, readColors } from '../src/tools/transmission/fig';
import { DT, Model } from '../src/tools/transmission/model';
import { drawSection } from '../src/tools/transmission/section';
import { drawSide } from '../src/tools/transmission/side';
import { canvas, installDom, log, pin, resetLog, unpin } from './snapshot/support';

/* 円・楕円・角丸に負の半径を渡すと例外になり、フレームのループが止まって、大きさが戻った後も図が空のままになる */
const RADII: Record<string, number[]> = { arc: [2], ellipse: [2, 3], roundRect: [4] };
const negative = (): string[] =>
  log().lines.filter((l) => {
    const m = l.match(/\.(arc|ellipse|roundRect)\((.*)\)$/);
    return !!m && RADII[m[1]].some((i) => Number(m[2].split(',')[i]) < 0);
  });

describe('図の大きさ', () => {
  beforeAll(() => {
    installDom();
    pin();
  });
  afterAll(unpin);
  beforeEach(resetLog);
  const m = new Model({ base: 1 });
  m.thr = 0.6;
  m.run(200 * DT);
  const f = m.snap();
  /** 3 つの図を同じ大きさで描く */
  const draw = (w: number, h: number) => {
    const cv = canvas(w, h),
      C = readColors();
    drawSection(cv, f, null, C);
    drawSide(cv, f, null, C);
    drawDrum(cv, f, C);
  };

  it('隠れていて大きさのない図は、描く対象にしない', () => {
    for (const [w, h] of [
      [0, 0],
      [0, 580],
      [660, 0],
      [8, 580],
    ])
      expect(drawable(canvas(w, h)), `${w}×${h}`).toBe(false);
    expect(drawable(canvas(9, 9))).toBe(true);
  });

  it('描く対象なら、低い図・狭い図でも半径が負にならない', () => {
    /* 828×122 は、横 844・縦 390 のスマートフォンの全画面での、右から見た図の大きさ */
    for (const [w, h] of [
      [9, 9],
      [9, 700],
      [700, 9],
      [828, 122],
      [176, 700],
      [700, 132],
      [700, 133],
      [660, 580],
    ]) {
      resetLog();
      draw(w, h);
      expect(log().lines.length).toBeGreaterThan(100);
      expect(negative(), `${w}×${h}`).toEqual([]);
    }
  });
});
