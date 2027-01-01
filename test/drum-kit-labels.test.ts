/** ドラムセットの「面の振動」: 叩く場所の名前が、ほかの名前・目印・図の端・操作部に重ならないこと */
import { describe, expect, it } from 'vitest';
import { Camera } from '../src/tools/drum-kit/camera';
import { type Box, SIZE } from '../src/tools/drum-kit/keys';
import { overlap, placeLabels, ringOf } from '../src/tools/drum-kit/labels';
import { onFace, PIECES } from '../src/tools/drum-kit/pieces';
import { keyOf, nameAt, PLACES } from '../src/tools/drum-kit/places';

/** 左・上・右・下の座標から四角を作る */
const rect = (l: number, t: number, r: number, b: number): Box => ({
  x: (l + r) / 2,
  y: (t + b) / 2,
  w: r - l,
  h: b - t,
});
/** 画面の幅ごとの、図の大きさと操作部の四角。ブラウザで測った値: 楽器の名前と時間・凡例・一時停止・比較の見出しと 2 つのボタン */
const SCREENS = {
  320: [286, 440, [8, 8, 141, 36], [8, 42, 150, 90], [194, 8, 278, 52], [8, 343, 119, 370], [8, 376, 278, 432]],
  360: [326, 440, [8, 8, 141, 36], [8, 42, 150, 90], [234, 8, 318, 52], [8, 343, 119, 370], [8, 376, 318, 432]],
  412: [378, 440, [8, 8, 141, 36], [8, 42, 258, 69], [286, 8, 370, 52], [8, 343, 119, 370], [8, 376, 370, 432]],
  1280: [
    1146,
    560,
    [12, 12, 217, 40],
    [12, 46, 262, 73],
    [1038, 12, 1134, 56],
    [12, 359, 123, 386],
    [12, 392, 252, 548],
  ],
} as const;
const CASES = Object.entries(SCREENS).flatMap(([width, [w, h, ...walls]]) =>
  [false, true].flatMap((keys) =>
    PIECES.map((p) => ({
      width,
      name: p.name,
      how: keys ? 'あり' : 'なし',
      p,
      keys,
      w,
      h,
      walls: walls.map(([l, t, r, b]) => rect(l, t, r, b)),
    })),
  ),
);

describe('「面の振動」の名前の配置', () => {
  it.each(CASES)('幅 $width の $name （キー $how ）', ({ p, keys, w, h, walls }) => {
    const cam = new Camera();
    Object.assign(cam, { w, h });
    cam.aim(p, 1);
    /* バスドラムの目印は 1 つ */
    const list = PLACES[p.id].slice(0, p.id === 'kick' ? 1 : 2),
      at = list.map(({ r, th }) => cam.project(onFace(p, r, th, p.id === 'hat' ? 7 : 0))),
      size = list.map(({ r }, i) => {
        const k = keys ? keyOf(p.id, i) : undefined,
          cap = k ? (k.code === 'Space' ? SIZE.wide.long : SIZE.wide.w) + 6 : 0;
        return { w: nameAt(p.id, r).length * 13 + 16 + cap, h: k ? 39 : 25 };
      }),
      boxes = placeLabels(at, size, { w, h }, walls);
    expect(boxes).toHaveLength(at.length);
    boxes.forEach((b, i) => {
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(8);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(w - 8);
      expect(b.y - b.h / 2).toBeGreaterThanOrEqual(8);
      expect(b.y + b.h / 2).toBeLessThanOrEqual(h - 8);
      for (const o of walls) expect(overlap(b, o)).toBe(false);
      for (const o of boxes.slice(i + 1)) expect(overlap(b, o)).toBe(false);
      for (const q of at) expect(overlap(b, ringOf(q))).toBe(false);
    });
  });
});
