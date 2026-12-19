/**
 * 丸いメニューの並べ方（DOM に触れない）。向きの矢印は四方、消去はどのブロックでも左上の決まった位置に置き、
 * ほかのボタン（音・箱の種類・中を見る）は外側の弧に並べる
 */

/** 消去の位置 [度]。0 が右、時計回り。左上 */
export const DEL_ANGLE = -135;
/** 消去までの距離。向きの矢印の円（半径 ri）の少し外で、隣の ↑・← のボタンと重ならない */
export const delRadius = (ri: number): number => ri * 1.27;

export interface ArcIn {
  /** 中心（画面の座標） */
  cx: number;
  cy: number;
  /** 並べる数 */
  n: number;
  /** 半径。収まらなければ少しずつ広げる */
  R0: number;
  /** ボタンの直径 */
  size: number;
  /** 画面の大きさ */
  W: number;
  H: number;
  /** 向きの矢印の円の半径 */
  ri: number;
}

/** 画面の中で、消去のボタンを避けた、いちばん長く続く弧に n 個を並べる。収まる弧がなければ画面の端を無視する */
export function arcAngles({ cx, cy, n, R0, size, W, H, ri }: ArcIn): { R: number; angles: number[] } {
  const mg = size / 2 + 4;
  const rd = delRadius(ri),
    del = (DEL_ANGLE * Math.PI) / 180;
  const clear = (R: number, r: number): boolean =>
    Math.hypot(R * Math.cos(r) - rd * Math.cos(del), R * Math.sin(r) - rd * Math.sin(del)) >= size + 4;
  let R = R0;
  for (let tries = 0; tries < 12; tries++) {
    /* 後半は画面の端を無視する（あとでメニューごとずらして画面に収める） */
    const free = tries >= 6;
    if (tries === 6) R = R0;
    const minStep = (((size + 8) / R) * 180) / Math.PI;
    const flags: boolean[] = [];
    for (let a = 0; a < 360; a += 2) {
      const r = (a * Math.PI) / 180,
        x = cx + R * Math.cos(r),
        y = cy + R * Math.sin(r);
      flags.push(clear(R, r) && (free || (x >= mg && x <= W - mg && y >= mg && y <= H - mg)));
    }
    let best: { start: number; span: number } | null = null;
    for (let s = 0; s < 180; s++) {
      if (!flags[s] || flags[(s + 179) % 180]) continue;
      let e = s;
      while (flags[(e + 1) % 180] && e - s < 179) e++;
      const span = (e - s) * 2;
      if (!best || span > best.span) best = { start: s * 2, span };
    }
    if (best && (n === 1 || best.span >= (n - 1) * minStep)) {
      /* 消去も 1 つと数えて等分すると、全周が空いているときに輪の形になる */
      const step = n > 1 ? Math.min(best.span / (n - 1), 360 / (n + 1), 52) : 0;
      const mid = best.start + best.span / 2;
      return { R, angles: [...Array(n)].map((_, i) => mid + (i - (n - 1) / 2) * step) };
    }
    R += 14;
  }
  return { R, angles: [...Array(n)].map((_, i) => DEL_ANGLE + ((i + 1) * 360) / (n + 1)) };
}

/** 丸いメニューに並べる箱の数の上限。超えるときは残りを窓から選ぶ */
export const MAX_RING_BOXES = 8;

/**
 * 丸いメニューに並べる箱の番号。count は箱の数、cur は今の箱、here は表示している盤（自分の中には置けないので除く）。
 * 多すぎるときは cur を含む 7 個にしぼり、more を true にする
 */
export function ringBoxes(count: number, cur: number, here: number): { list: number[]; more: boolean } {
  const all = boxChoices(count, here);
  if (all.length <= MAX_RING_BOXES) return { list: all, more: false };
  const m = MAX_RING_BOXES - 1,
    at = Math.max(0, all.indexOf(cur));
  const from = Math.min(Math.max(0, at - (m >> 1)), all.length - m);
  return { list: all.slice(from, from + m), more: true };
}
/** 箱のブロックに選べる箱の番号 */
export const boxChoices = (count: number, here: number): number[] =>
  [...Array(count)].map((_, i) => i + 1).filter((i) => i !== here);
