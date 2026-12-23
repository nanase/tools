/** グラフの線の端に添える式の置き場所 */

export interface End {
  id: number;
  /** 線の端 */
  x: number;
  y: number;
  /** 式の幅 */
  w: number;
}
export interface Area {
  /** 図の左端・右端・上端・下端と、キャンバスの幅 */
  l: number;
  r: number;
  t: number;
  b: number;
  W: number;
}
/** 名前どうしの縦の間隔 */
const ROW = 23;

/** 名前の左端と、縦の中心を返す。右端に届いた線は右に縦へ並べ、上へ抜けた線は抜けた所のそばに置く。nx は n の縦線の位置で、名前を重ねない */
export function placeNames(ends: readonly End[], a: Area, nx = -1e9): Map<number, readonly [x: number, y: number]> {
  const right = ends.filter((e) => e.x > a.r - 3).sort((p, q) => q.y - p.y),
    up = ends.filter((e) => e.x <= a.r - 3).sort((p, q) => p.x - q.x),
    out = new Map<number, readonly [number, number]>(),
    ys: number[] = [];
  let y = a.b + 8;
  for (const e of right) {
    y = Math.min(y - ROW, e.y);
    ys.push(y);
  }
  /* 上へはみ出した分は押し戻す */
  let lim = 12;
  for (let i = ys.length - 1; i >= 0; i--) {
    ys[i] = Math.max(ys[i], lim);
    lim = ys[i] + ROW;
  }
  /* 長い式は、図の右端に収まるところまで左へ寄せる */
  const put: (readonly [x0: number, x1: number, y: number])[] = [];
  right.forEach((e, i) => {
    const x = Math.max(a.l, Math.min(a.r + 7, a.W - e.w - 4));
    out.set(e.id, [x, ys[i]]);
    put.push([x, x + e.w, ys[i]]);
  });
  for (const e of up) {
    const max = a.W - e.w - 4,
      free = (x: number, y1: number, lines: boolean): boolean =>
        x >= a.l &&
        x <= max &&
        !put.some((r) => x < r[1] + 3 && x + e.w > r[0] - 3 && Math.abs(r[2] - y1) < ROW) &&
        !(lines && [nx, ...up.filter((o) => o !== e).map((o) => o.x)].some((o) => o > x - 2 && o < x + e.w + 2));
    /* ほかの線や名前に重ならない側に置く。どちらも埋まっていれば段を下げ、なければ線との重なりを許す */
    const spots = [0, 1, 2, 3, 4].flatMap((r) =>
      [e.x + 6, e.x - e.w - 6].map((x) => [x, a.t + 12 + r * (ROW + 1)] as const),
    );
    const at = spots.find((p) => free(...p, true)) ??
      spots.find((p) => free(...p, false)) ?? [Math.min(e.x + 6, max), a.t + 12];
    out.set(e.id, at);
    put.push([at[0], at[0] + e.w, at[1]]);
  }
  return out;
}
