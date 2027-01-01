/** 「面の振動」の、叩く場所の目印に付ける名前の置き場所。ほかの名前・目印・図の端・操作部と重ならない側を選ぶ */
import type { Box } from './keys';

/** 目印の円の半径と、目印から名前まで・図の端から名前までの間隔 [px] */
export const RING = 12;
const NEAR = 2,
  EDGE = 8;
/** 目印から見た名前の側。前のものほど優先する。[横, 縦] は -1 が左・上、1 が右・下 */
const SIDES = [
  [1, 0],
  [-1, 0],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
  [0, 1],
  [0, -1],
] as const;
/** 減点: 図の端や操作部と重なる・ほかの名前や目印と重なる */
const COST = { wall: 1000, label: 100 };

type P2 = readonly [number, number];
type Size = Pick<Box, 'w' | 'h'>;

export const overlap = (a: Box, b: Box): boolean =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
/** 目印の円を囲む四角 */
export const ringOf = ([x, y]: P2): Box => ({ x, y, w: RING * 2, h: RING * 2 });

function beside([x, y]: P2, s: Size, [dx, dy]: (typeof SIDES)[number]): Box {
  const gap = RING + NEAR;
  /* 斜めに置くときは、円の角の空きの分だけ横を近づける */
  return { ...s, x: x + dx * ((dy ? RING / 2 : gap) + s.w / 2), y: y + dy * (gap + s.h / 2) };
}

/** 目印 at に付ける大きさ size の名前の四角を、まとめて決める。walls は操作部 */
export function placeLabels(at: readonly P2[], size: readonly Size[], area: Size, walls: readonly Box[]): Box[] {
  const solo = at.map((p, i) =>
    SIDES.map((side, k) => {
      const b = beside(p, size[i], side),
        out =
          Math.abs(b.x - area.w / 2) > (area.w - b.w) / 2 - EDGE ||
          Math.abs(b.y - area.h / 2) > (area.h - b.h) / 2 - EDGE;
      let cost: number = k + (out ? COST.wall : 0);
      for (const w of walls) if (overlap(b, w)) cost += COST.wall;
      at.forEach((q, j) => {
        if (j !== i && overlap(b, ringOf(q))) cost += COST.label;
      });
      return { b, cost };
    }),
  );
  /* 目印は 2 つまでなので、置き方の組み合わせをすべて比べる */
  let best: { cost: number; list: Box[] } = { cost: Number.POSITIVE_INFINITY, list: [] };
  const go = (i: number, list: Box[], cost: number): void => {
    if (cost >= best.cost) return;
    if (i === solo.length) {
      best = { cost, list };
      return;
    }
    for (const c of solo[i])
      go(i + 1, [...list, c.b], cost + c.cost + COST.label * list.filter((o) => overlap(o, c.b)).length);
  };
  go(0, [], 0);
  return best.list;
}
