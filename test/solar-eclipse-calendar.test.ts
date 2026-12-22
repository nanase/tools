/** 日食のページの日付: 日本時間と世界時で日が変わるとき */
import { describe, expect, it } from 'vitest';
import { calToJd } from '../src/lib/astro/time';
import { calAt, dayGap } from '../src/tools/solar-eclipse/calendar';

/** 2012-05-20 の金環日食。t0 は 2012-05-21 0 時（TD）、最大食は 23:53:54 TD */
const el = { jd0: calToJd(2012, 5, 21), dt: 67.7 };
const greatest = 23 + 53 / 60 + 54 / 3600 - 24;

describe('日食の日付', () => {
  it('日本時間では翌日になる', () => {
    expect(calAt(el, greatest, 0)).toMatchObject({ year: 2012, month: 5, day: 20 });
    expect(calAt(el, greatest, 9)).toMatchObject({ year: 2012, month: 5, day: 21 });
    expect(calAt(el, greatest, 9).hour).toBeCloseTo(8 + 52 / 60 + 46 / 3600, 3);
  });

  it('秒に丸めて 0 時になる時刻は、次の日の 0 時にする', () => {
    const t = (67.7 - 0.4) / 3600;
    expect(calAt(el, t, 0)).toMatchObject({ day: 21 });
    expect(calAt(el, t, 0).hour).toBeCloseTo(0, 3);
  });

  it('年をまたぐ', () => {
    const e = { jd0: calToJd(2000, 1, 1), dt: 0 };
    expect(calAt(e, -3, 0)).toMatchObject({ year: 1999, month: 12, day: 31 });
    expect(calAt(e, -3, 9)).toMatchObject({ year: 2000, month: 1, day: 1 });
  });

  it('食の途中で日をまたぐと、何日離れているかを返す', () => {
    expect(dayGap(el, 1, -1, 0)).toBe(-1);
    expect(dayGap(el, -1, 1, 0)).toBe(1);
    expect(dayGap(el, 1, -1, 9)).toBe(0);
  });
});
