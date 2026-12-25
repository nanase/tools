import { describe, expect, it } from 'vitest';
import { type Day, dayOf } from '../src/tools/sunrise/day';
import { skyFrame, solsticeNames } from '../src/tools/sunrise/sky';
import { boxOf, type Label, overlaps, placeLabels } from '../src/tools/sunrise/sky-labels';

const Y = 2026;
/** 図の大きさ: 幅 1280・1440 の画面と、幅 412 の画面で大きく出したとき */
const SIZES = [
  [792, 398],
  [350, 228],
] as const;
/** 緯度 lat・経度 0° の 6 月 21 日と 12 月 21 日（世界時の 1 日） */
const dayAt = (lat: number, m: number, d: number): Day => dayOf(lat, 0, Date.UTC(Y, m, d), Date.UTC(Y, m, d + 1));
const fmt = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};
/** 文字の幅の見積もり: 漢字とかなは 1 字分、数字と記号は 0.65 字分 */
const measure = (s: string, size: number): number =>
  [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2000 ? 1 : 0.65) * size, 0);

function labels(lat: number, day: Day, sol: readonly [Day, Day], [w, h]: readonly [number, number]): Label[] {
  const [a, b] = solsticeNames(lat);
  return placeLabels({
    frame: skyFrame(w, h, lat),
    day,
    solstice: [
      [sol[0], a],
      [sol[1], b],
    ],
    floor: -20,
    fmt,
    measure,
  });
}

describe('空の図の文字', () => {
  it('どの緯度・日付・幅でも、文字どうしが重ならず図からはみ出さない', () => {
    const bad: string[] = [];
    for (let lat = -90; lat <= 90; lat += 5) {
      const la = Math.max(-89.9, Math.min(89.9, lat));
      const sol = [dayAt(la, 5, 21), dayAt(la, 11, 21)] as const;
      for (let m = 0; m < 12; m++) {
        const day = dayAt(la, m, 21);
        for (const size of SIZES) {
          const ls = labels(la, day, sol, size);
          for (const [i, p] of ls.entries()) {
            const b = boxOf(p);
            if (p.kind !== 'dir' && (b.l < 0 || b.r > size[0] || b.t < 0 || b.b > size[1]))
              bad.push(`${la}° ${m + 1}月 ${size[0]}: ${p.s} がはみ出す`);
            for (const q of ls.slice(i + 1))
              if (overlaps(b, boxOf(q))) bad.push(`${la}° ${m + 1}月 ${size[0]}: ${p.s} と ${q.s}`);
          }
          const want = solsticeNames(la).filter((_, i) => Math.max(...sol[i].hs) > -20);
          const got = ls.filter((l) => l.kind === 'solstice').map((l) => l.s);
          if (got.join() !== want.join())
            bad.push(`${la}° ${m + 1}月 ${size[0]}: ${want.join()} のうち ${got.join()} だけ`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('東京では、夏至を道すじの上、冬至を下に置く', () => {
    const sol = [dayAt(35.68, 5, 21), dayAt(35.68, 11, 21)] as const;
    const f = skyFrame(...SIZES[0], 35.68);
    const ls = labels(35.68, dayAt(35.68, 2, 21), sol, SIZES[0]);
    const y = (s: string) => ls.find((l) => l.s === s)?.y ?? Number.NaN;
    expect(y('夏至')).toBeLessThan(f.Y(Math.max(...sol[0].hs)));
    expect(y('冬至')).toBeGreaterThan(f.Y(Math.max(...sol[1].hs)));
  });
});
