/**
 * 正面を向けた文字の置き場。文字の中央を基板の上の点に留め、部品やほかの文字に重なる分だけ画面の中でずらす。
 * ずらす量は少しずつ変え、視点を回している間に文字が跳ばないようにする
 */
import { clamp } from '@lib/num/clamp';

export interface Spot {
  /** 基板に留めた中央の点（図の座標） */
  x: number;
  y: number;
  /** 込み合うときの、もう 1 つの置き場（部品の反対側） */
  alt?: readonly [number, number];
  /** 半分の大きさ */
  w: number;
  h: number;
  /** 横に並ぶ文字との間。2 つのうち狭いほうを空ける */
  gap: number;
  /** IC の本体の上に置く文字 */
  on: boolean;
  /** ずらした量 */
  dx: number;
  dy: number;
}
/** よける所: 中心と半分の大きさ。body は IC の本体で、その上に置く文字はよけない */
export type Block = readonly [x: number, y: number, w: number, h: number, body?: boolean];

/** これより小さい重なりは直さない */
const SLACK = 1.5;
/** 縦に並ぶ文字との間。SLACK より広くし、見逃した重なりでも文字の形が触れないようにする。IC の中は狭いので詰める */
const line = (a: Spot, b: Spot): number => (a.on && b.on ? 0.5 : 3);
/** 残りの重なりがこれより小さければ、押し合うのをやめる */
const DONE = 0.2;
/** 押し合いで文字が動きうる範囲。これより離れた部品は見ない */
const NEAR = 60;
/** 空いている所を探す範囲 */
const REACH = 46;

/**
 * 1 コマ分進める。まだ動いていれば true。W・H は図の大きさ、edge は図の外に出た点の文字を端に残す幅（0 なら残さない）で、now なら一度に置く
 */
export function settle(
  ls: Spot[],
  blocks: readonly Block[],
  W: number,
  H: number,
  edge: number,
  now: boolean,
): boolean {
  /* 図の中の文字は、図の外へ出さない。拡大しているときは、端で切れる文字を中へ戻すと部品に重なるので、切れるままにする */
  const inside = (l: Spot) =>
      edge > 0
        ? l.x > -edge && l.x < W + edge && l.y > -edge && l.y < H + edge
        : l.x >= l.w && l.x <= W - l.w && l.y >= l.h && l.y <= H - l.h,
    hold = (l: Spot, a: [number, number]) => {
      if (!inside(l)) return;
      a[0] = clamp(a[0], l.w + 2, W - l.w - 2);
      a[1] = clamp(a[1], l.h + 2, H - l.h - 2);
    };
  const p = ls.map((l) => [l.x, l.y] as [number, number]),
    /* 毎コマ通るので、届く所にある部品だけを先に選んでおく */
    near = ls.map((l) =>
      blocks.filter(
        ([x, y, w, h, body]) =>
          !(body && l.on) && Math.abs(l.x - x) < l.w + w + NEAR && Math.abs(l.y - y) < l.h + h + NEAR,
      ),
    );
  for (let n = 0; n < 30; n++) {
    let hit = false;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i] as Spot,
        a = p[i] as [number, number],
        bs = near[i] as Block[];
      for (let k = 0; k < bs.length; k++) {
        const b = bs[k] as Block,
          ox = l.w + b[2] - Math.abs(a[0] - b[0]),
          oy = l.h + b[3] - Math.abs(a[1] - b[1]);
        if (ox <= 0 || oy <= 0) continue;
        if (ox > DONE && oy > DONE) hit = true;
        /* 元の点のある側へ、短いほうで押し出す */
        if (ox < oy) a[0] += (l.x < b[0] ? -ox : ox) * 0.7;
        else a[1] += (l.y < b[1] ? -oy : oy) * 0.7;
      }
      for (let j = i + 1; j < ls.length; j++) {
        const m = ls[j] as Spot,
          b = p[j] as [number, number],
          ox = l.w + m.w + Math.min(l.gap, m.gap) - Math.abs(a[0] - b[0]);
        if (ox <= 0) continue;
        const oy = l.h + m.h + line(l, m) - Math.abs(a[1] - b[1]);
        if (oy <= 0) continue;
        if (ox > DONE && oy > DONE) hit = true;
        if (ox < oy) {
          const d = (a[0] < b[0] ? -ox : ox) * 0.5;
          a[0] += d;
          b[0] -= d;
        } else {
          const d = (a[1] < b[1] ? -oy : oy) * 0.5;
          a[1] += d;
          b[1] -= d;
        }
      }
      hold(l, a);
    }
    if (!hit) break;
  }
  /* 押し合って抜けられない文字は、留めた点のまわりと、部品の反対側で空いている所を探す */
  ls.forEach((l, i) => {
    const at = p[i] as [number, number],
      out = !inside(l),
      free = (x: number, y: number) =>
        (out || (x >= l.w && x <= W - l.w && y >= l.h && y <= H - l.h)) &&
        blocks.every(
          ([bx, by, w, h, body]) =>
            (body && l.on) || Math.abs(x - bx) > l.w + w - SLACK || Math.abs(y - by) > l.h + h - SLACK,
        ) &&
        ls.every((m, j) => {
          const [mx, my] = p[j] as [number, number];
          return (
            j === i ||
            Math.abs(x - mx) > l.w + m.w + Math.min(l.gap, m.gap) - SLACK ||
            Math.abs(y - my) > l.h + m.h + line(l, m) - SLACK
          );
        });
    if (free(...at)) return;
    let best = Number.POSITIVE_INFINITY;
    for (let r = 0; r <= REACH && r < best; r += 2)
      for (let k = 0; k < (l.alt ? 48 : 24); k++) {
        const [ox, oy] = k < 24 || !l.alt ? [l.x, l.y] : l.alt,
          x = ox + r * Math.cos((k * Math.PI) / 12),
          y = oy + r * Math.sin((k * Math.PI) / 12),
          /* 今の置き場に近いほうを選び、視点を少し回すたびに反対側へ移るのを避ける */
          c = r + (k < 24 ? 0 : 4) + 0.3 * Math.hypot(x - l.x - l.dx, y - l.y - l.dy);
        if (c >= best || !free(x, y)) continue;
        best = c;
        at[0] = x;
        at[1] = y;
      }
  });
  let moving = false;
  ls.forEach((l, i) => {
    const [x, y] = p[i] as [number, number],
      ex = x - l.x - l.dx,
      ey = y - l.y - l.dy;
    if (now || Math.hypot(ex, ey) < 0.15) {
      l.dx += ex;
      l.dy += ey;
      return;
    }
    l.dx += ex * 0.3;
    l.dy += ey * 0.3;
    moving = true;
  });
  return moving;
}
