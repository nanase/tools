/** サイフォンの断面図: 狭い画面で「落差」のラベルを置く位置を選ぶ */
import type { Box } from './fig';

/** ラベルの行の高さ [px]（1 行・2 行） */
const H1 = 17,
  H2 = 34;

export interface GapIn {
  /** 落差の縦の線の x と、上下の端 */
  x: number;
  top: number;
  bottom: number;
  /** 1 行で書いたときと、「落差」と値の 2 行に分けたときの幅 */
  one: number;
  two: number;
  /** 図の大きさ */
  W: number;
  H: number;
  /** 避ける範囲（管・水・ほかの文字） */
  avoid: readonly Box[];
}
export interface GapSpot {
  two: boolean;
  /** ラベルの右端と、縦の中央 */
  x: number;
  y: number;
}
/** 例ごとに、前に選んだ置き方。水位や台の高さが動く間にラベルが行き来しないよう、重ならない限り同じ置き方を続ける */
const LAST = new WeakMap<object, number>();

/** 2 つの範囲が重なる面積 [px²] */
const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
/** ラベルの範囲 */
export const spotBox = (p: GapSpot, q: GapIn): Box => {
  const h = (p.two ? H2 : H1) / 2;
  return [p.x - (p.two ? q.two : q.one), p.y - h, p.x, p.y + h];
};
/** ラベルの置き方の候補。先のものほど優先する。線の左の中央・上寄り・下寄り、線の上の端の上、下の端の下、上の端の上でほかのラベルを越えた位置 */
function spots(q: GapIn): (GapSpot | null)[] {
  const out: (GapSpot | null)[] = [],
    span = q.bottom - q.top;
  for (const u of [0.5, 0.25, 0.75])
    for (const two of [false, true]) {
      const h = two ? H2 : H1,
        free = span - h - 4;
      /* 線の間に入らない高さなら、中央だけを残す */
      out.push(free < 0 && (two || u !== 0.5) ? null : { two, x: q.x - 6, y: q.top + 2 + h / 2 + free * u });
    }
  for (const two of [false, true]) {
    const h = two ? H2 : H1;
    out.push({ two, x: q.x + 1, y: q.top - 4 - h / 2 }, { two, x: q.x + 1, y: q.bottom + 4 + h / 2 });
  }
  /* 線の上の端のすぐ上に「頂上の負圧」のラベルなどが並ぶときは、ぶつかるものを越える高さまで上げる */
  const up: GapSpot = { two: false, x: q.x + 1, y: q.top - 4 - H1 / 2 };
  for (let i = 0; i < 8; i++) {
    const b = spotBox(up, q),
      over = q.avoid.filter((a) => overlap(b, a) > 0);
    if (!over.length) break;
    up.y = Math.min(...over.map((a) => a[1])) - 1 - H1 / 2;
  }
  out.push(up);
  return out;
}
/** ラベルが避ける範囲に重なる面積と、図の外へ出る面積 [px²] */
function cost(p: GapSpot, q: GapIn): number {
  const b = spotBox(p, q),
    area = (b[2] - b[0]) * (b[3] - b[1]);
  let c = (area - overlap(b, [2, 2, q.W - 2, q.H - 2])) * 10;
  for (const a of q.avoid) c += overlap(b, a);
  return c < 1e-6 ? 0 : c;
}
/** 重ならない最初の候補。なければ重なりのいちばん小さい候補。key は例 */
export function gapSpot(key: object, q: GapIn): GapSpot {
  const list = spots(q),
    costs = list.map((p) => (p ? cost(p, q) : Infinity)),
    last = LAST.get(key) ?? -1,
    i = costs[last] === 0 ? last : costs.indexOf(Math.min(...costs));
  LAST.set(key, i);
  return list[i] as GapSpot;
}
