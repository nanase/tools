/** 図の解説の目印（lib/ui/figure-notes.ts）を、指と重ならない位置に置く計算と、目印の上からの操作 */
import type { Pt, Spot } from '@lib/ui/figure-notes';
import { DROP } from './field';
import type { Kind } from './model';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 円 [x, y, 半径] */
export type Disc = readonly [number, number, number];

/**
 * 解説の目印の上からドラッグしても、下の図を動かせるようにする。動かさずに離したときは、目印を押したことになる
 * @param fig 目印と図を包む要素
 * @param hit 図の操作を受ける要素
 * @param can その位置から図を動かせるか（画面の座標）
 */
export function through(fig: HTMLElement, hit: HTMLElement, can: (x: number, y: number) => boolean): void {
  const onMark = (e: Event): boolean => !!(e.target as Element).closest?.('.fnote-mark');
  let from: PointerEvent | null = null;
  fig.addEventListener('pointerdown', (e) => {
    if (!e.button && onMark(e) && can(e.clientX, e.clientY)) from = e;
  });
  addEventListener('pointermove', (e) => {
    if (from?.pointerId !== e.pointerId || Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < 5) return;
    const { pointerId, pointerType, clientX, clientY, isPrimary } = from,
      same = { pointerId, pointerType, isPrimary, buttons: 1 };
    from = null;
    hit.dispatchEvent(new PointerEvent('pointerdown', { ...same, clientX, clientY, button: 0 }));
    hit.dispatchEvent(new PointerEvent('pointermove', { ...same, clientX: e.clientX, clientY: e.clientY }));
  });
  for (const n of ['pointerup', 'pointercancel'] as const)
    addEventListener(n, (e) => {
      if (from?.pointerId === e.pointerId) from = null;
    });
  fig.addEventListener(
    'touchmove',
    (e) => {
      const t = e.changedTouches[0];
      if (onMark(e) && can(t.clientX, t.clientY) && e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
}

/** 位置 (x, y) のまわりの候補 */
export const ring = (x: number, y: number, r: number): Pt[] =>
  [-0.8, -2.35, -1.57, Math.PI, 0, 2.6, 1.57, 0.8].flatMap((a) =>
    [1, 1.5].map((s): Pt => [x + Math.cos(a) * r * s, y + Math.sin(a) * r * s]),
  );

/** 上から見た指やペンの範囲。先から根元までを円で表す。k は 1 mm の px */
export function body(x: number, y: number, k: number, kind: Kind): Disc[] {
  if (kind === 'water') return [[x, y, DROP * k]];
  if (kind === 'pen') return [0, 8, 16].map((d): Disc => [x + d * 0.58 * k, y + d * 0.81 * k, 2.5 * k]);
  return [0.5, 7, 14, 21].map((d): Disc => [x, y + d * k, 8 * k]);
}

/** 候補のうち、避けたい点から最も離れた位置。名前は横に長いので、横の距離を短く数える */
export function apart(cands: readonly Pt[], from: readonly Pt[]): Pt {
  const gap = (c: Pt): number => Math.min(...from.map((q) => Math.hypot((q[0] - c[0]) * 0.6, q[1] - c[1])));
  return [...cands].sort((a, b) => gap(b) - gap(a))[0];
}

/** 中心が (x, y) の長方形どうしが重なる面積 */
const shared = (a: Box, b: Box): number =>
  Math.max(0, (a.w + b.w) / 2 - Math.abs(a.x - b.x)) * Math.max(0, (a.h + b.h) / 2 - Math.abs(a.y - b.y));
/** 名前の高さ [px]。lib/ui/figure-notes.css と同じ */
const NAME = 28;
/**
 * 名前の中心を、ほかの文字に重ならない位置に置く。want が空いていなければ、候補のうち最も近い空きを使う。
 * 空きがなければ、重なりが最も小さい位置にする。置いた範囲は taken に加える
 * @param w 名前の幅
 * @param taken 避ける範囲。x・y は中心
 */
export function seat(want: Pt, w: number, cands: readonly Pt[], taken: Box[]): Pt {
  const away = (c: Pt): number => Math.hypot(c[0] - want[0], c[1] - want[1]);
  const hit = ([x, y]: Pt): number => taken.reduce((n, b) => n + shared({ x, y, w: w + 4, h: NAME }, b), 0);
  let best = want,
    least = hit(want);
  if (least)
    for (const c of [...cands].sort((a, b) => away(a) - away(b))) {
      const n = hit(c);
      if (n < least) [best, least] = [c, n];
      if (!n) break;
    }
  taken.push({ x: best[0], y: best[1], w, h: NAME });
  return best;
}

/** 目印の押せる範囲の大きさ [px]。lib/ui/figure-notes.css と同じ */
const MARK = 44;

/**
 * 目印の位置を決める。初めの位置・候補の順に調べ、指に重ならず、押せる範囲もほかの目印に重ならない位置を使う。
 * そのような位置がなければ、丸が重ならない位置、最も離れた位置の順に選ぶ
 * @param cands 要素の id ごとの候補
 * @param avoid 避ける範囲
 * @param area 目印を置く範囲。ガラスの外に出ると、目印の上から指を動かせなくなる
 */
export function spread(
  spots: readonly Spot[],
  cands: Readonly<Record<string, readonly Pt[]>>,
  avoid: readonly Disc[],
  area: Box | ((id: string) => Box),
): Spot[] {
  const used: Disc[] = [];
  return spots.map((s) => {
    const first = s.dot ?? s.to ?? s.at;
    if (!first) return s;
    const { x, y, w, h } = typeof area === 'function' ? area(s.id) : area,
      inside = ([a, b]: Pt): boolean => a > x + 12 && b > y + 12 && a < x + w - 12 && b < y + h - 12,
      gap = ([a, b]: Pt): number =>
        Math.min(99, ...[...avoid, ...used].map(([p, q, r]) => Math.hypot(a - p, b - q) - r)),
      all = [first, ...(cands[s.id] ?? [])].filter(inside),
      free = ([a, b]: Pt): boolean => used.every(([p, q]) => Math.max(Math.abs(a - p), Math.abs(b - q)) >= MARK),
      open = all.filter((c) => gap(c) > 15),
      dot = open.find(free) ?? open[0] ?? [...all].sort((a, b) => gap(b) - gap(a))[0] ?? first;
    used.push([dot[0], dot[1], 17]);
    return { ...s, dot };
  });
}
