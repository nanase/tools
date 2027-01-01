/** ショートカットキーと、映像の中のキーの表示。楽器・スタンドと重ならない所を画面の上で探し、短い線で楽器と結ぶ */
import type { P3 } from '@lib/gfx/solid';
import { $, svgEl } from '@lib/ui/dom';
import type { Camera } from './camera';
import { PEDAL, type Rod } from './geometry';
import { apply, frame, isPlate, PIECES, type Piece, type PieceId } from './pieces';

/** ハイハットのペダルも、キーの表示では楽器と同じに扱う */
export type Target = PieceId | 'pedal';
export interface Key {
  /** KeyboardEvent.code。日本語入力がオンでも変わらない */
  code: string;
  /** 画面に出す文字 */
  name: string;
  id: Target;
  /** 叩く場所（中心からの割合） */
  r: number;
}
/** 楽器のキー。奏者から見た上下左右の並びを、キーボードの 3 段に合わせる */
export const KEYS: readonly Key[] = [
  { code: 'KeyE', name: 'E', id: 'crash', r: 0.93 },
  { code: 'KeyI', name: 'I', id: 'ride', r: 0.62 },
  { code: 'KeyO', name: 'O', id: 'ride', r: 0.2 },
  { code: 'KeyS', name: 'S', id: 'hat', r: 0.88 },
  { code: 'KeyG', name: 'G', id: 'tom1', r: 0.1 },
  { code: 'KeyH', name: 'H', id: 'tom2', r: 0.1 },
  { code: 'KeyZ', name: 'Z', id: 'pedal', r: 0.7 },
  { code: 'KeyC', name: 'C', id: 'snare', r: 0.8 },
  { code: 'KeyV', name: 'V', id: 'snare', r: 0.1 },
  { code: 'KeyM', name: 'M', id: 'floor', r: 0.1 },
  { code: 'Space', name: 'Space', id: 'kick', r: 0.06 },
];
/** フィルのキー。楽器のキーから離れている */
export const FILL_KEY = 'Enter';

type P2 = readonly [number, number];
/** 四角。x・y は中心 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 休んでいるスティック。できるだけ重ねない */
const RESTING: readonly Rod[] = [-1, 1].map((i) => ({ a: [i * 330, 760, 440], b: [i * 490, 875, 802], r: 7 }));
/** 置ける所が少ない楽器から決める */
const ORDER: readonly Target[] = ['kick', 'pedal', 'snare', 'tom1', 'tom2', 'floor', 'hat', 'ride', 'crash'];
/** キーの四角の幅・スペースキーの幅・影を含めた高さ・間隔 [px]。映像の幅が NARROW 未満では小さくする */
export const SIZE = { wide: { w: 26, long: 60, h: 29 }, small: { w: 22, long: 50, h: 25 } },
  GAP = 4,
  NARROW = 520;
/** 重なったときの減点。小さいほど重なってもよい */
const COST = { box: 1500, piece: 1000, rod: 220, stick: 70 };

const side = (o: P2, a: P2, b: P2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
/** 点の集まりを囲む凸の形 */
export function hull(p: readonly P2[]): P2[] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    half = (q: P2[]) => {
      const o: P2[] = [];
      for (const v of q) {
        while (o.length > 1 && side(o[o.length - 2], o[o.length - 1], v) <= 0) o.pop();
        o.push(v);
      }
      o.pop();
      return o;
    };
  return [...half(s), ...half([...s].reverse())];
}
const inside = (p: P2, h: readonly P2[]): boolean => h.every((a, i) => side(a, h[(i + 1) % h.length], p) >= 0);
/** 線分 ab の上の、p に最も近い点 */
function foot(p: P2, a: P2, b: P2): P2 {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    u = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
  return [a[0] + x * u, a[1] + y * u];
}
/** 形の縁の上の、p に最も近い点 */
function nearest(p: P2, h: readonly P2[]): P2 {
  let o = h[0],
    d = Number.POSITIVE_INFINITY;
  h.forEach((a, i) => {
    const q = foot(p, a, h[(i + 1) % h.length]),
      e = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (e < d) {
      d = e;
      o = q;
    }
  });
  return o;
}
/** 点と四角の距離 */
const toBox = (p: P2, b: Box): number =>
  Math.hypot(Math.max(0, Math.abs(p[0] - b.x) - b.w / 2), Math.max(0, Math.abs(p[1] - b.y) - b.h / 2));
/** 四角と凸の形の距離。重なっていれば 0 */
export function apart(b: Box, h: readonly P2[]): number {
  if (inside([b.x, b.y], h)) return 0;
  let d = Math.min(...h.map((p) => toBox(p, b)));
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const c: P2 = [b.x + (sx * b.w) / 2, b.y + (sy * b.h) / 2];
      if (inside(c, h)) return 0;
      const q = nearest(c, h);
      d = Math.min(d, Math.hypot(q[0] - c[0], q[1] - c[1]));
    }
  return d;
}
const clash = (a: Box, b: Box): boolean =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 6 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 6;

/** 置き場所の候補。q は線を引く楽器の縁の点、turn は楽器の中心から見た向きの番号、up は縦に並べるか */
interface Pick {
  cost: number;
  b: Box;
  q: P2;
  turn: number;
  up: boolean;
}
export class KeyCaps {
  private readonly caps: ReadonlyMap<Target, { el: HTMLElement; line: SVGLineElement }>;
  /** 前に置いた向き。視点が少し動いても、なるべく同じ側に置く */
  private readonly turn = new Map<Target, number>();

  constructor(
    private readonly box: HTMLElement,
    private readonly rods: readonly Rod[],
  ) {
    const svg = $<SVGSVGElement>('svg', box);
    this.caps = new Map(ORDER.map((id) => [id, { el: $(`[data-kit="${id}"]`, box), line: svgEl('line', {}, svg) }]));
  }

  /** 楽器の輪郭（画面の座標） */
  private outline(p: Piece, cam: Camera): P2[] {
    const f = frame(p.c, p.n),
      R = p.R + (isPlate(p) ? 0 : 11),
      out: P2[] = [];
    for (const y of p.depth === undefined ? [0, p.R * 0.12] : [4, -p.depth])
      for (let k = 0; k < 20; k++) {
        const t = (k / 20) * Math.PI * 2,
          s = y > 4 ? R * 0.3 : R;
        out.push(cam.project(apply(f, Math.cos(t) * s, y, Math.sin(t) * s)));
      }
    return hull(out);
  }

  /** 置き場所を決め直す。映像の大きさか視点が変わったときに呼ぶ */
  layout(cam: Camera): void {
    const { w, h, eye, vp } = cam,
      cap = w < NARROW ? SIZE.small : SIZE.wide,
      far = (p: P3) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]),
      shapes = new Map<Target, { h: P2[]; d: number }>([
        ...PIECES.map((p) => [p.id, { h: this.outline(p, cam), d: far(p.c) }] as const),
        ['pedal', { h: hull(PEDAL.map((p) => cam.project(p))), d: far(PEDAL[0]) }],
      ]),
      px = Math.hypot(vp[1], vp[5], vp[9]) * h * 0.5,
      flat = (q: Rod, cost: number) => ({
        cost,
        a: cam.project(q.a),
        b: cam.project(q.b),
        r: (q.r * px) / far([(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, (q.a[2] + q.b[2]) / 2]),
      }),
      rods = [...this.rods.map((q) => flat(q, COST.rod)), ...RESTING.map((q) => flat(q, COST.stick))],
      done: Box[] = [];
    this.box.classList.toggle('drm-small', cap === SIZE.small);

    /** 候補の減点。limit を超えたら途中でやめる */
    const judge = (id: Target, b: Box, q: P2, limit: number): number => {
      const own = shapes.get(id);
      if (!own) return Number.POSITIVE_INFINITY;
      const mine = apart(b, own.h);
      let s = 0;
      for (const [o, v] of shapes) {
        if (o === id) continue;
        if (s > limit) return s;
        const e = apart(b, v.h);
        if (e < 5) s += COST.piece;
        else if (e < mine + 8) s += 60 - e;
        /* 線の先がほかの楽器に隠れる */
        if (inside(q, v.h)) s += v.d < own.d ? 600 : 90;
      }
      for (const r of rods) {
        if (s > limit) return s;
        const f = foot([b.x, b.y], r.a, r.b);
        if (Math.hypot(f[0] - b.x, f[1] - b.y) > r.r + (b.w + b.h) / 2 + 3) continue;
        let e = toBox(f, b);
        for (let i = 0; i <= 8; i++)
          e = Math.min(e, toBox([r.a[0] + ((r.b[0] - r.a[0]) * i) / 8, r.a[1] + ((r.b[1] - r.a[1]) * i) / 8], b));
        if (e - r.r < 3) s += r.cost;
      }
      for (const o of done) if (clash(o, b)) s += COST.box;
      for (const o of done) if (toBox([b.x, b.y], o) < 44) s += 40;
      return s;
    };

    for (const id of ORDER) {
      const own = shapes.get(id),
        slot = this.caps.get(id);
      if (!own || !slot) continue;
      const n = slot.el.children.length,
        one = id === 'kick' ? cap.long : cap.w,
        cx = own.h.reduce((s, p) => s + p[0], 0) / own.h.length,
        cy = own.h.reduce((s, p) => s + p[1], 0) / own.h.length,
        before = this.turn.get(id);
      let best: Pick | null = null;
      /* キーが 2 つの楽器は、横と縦の並びを試す */
      for (const up of n > 1 ? [false, true] : [false])
        for (let turn = 0; turn < 32; turn++) {
          const t = (turn / 32) * Math.PI * 2,
            size = {
              w: up ? one : n * one + (n - 1) * GAP,
              h: up ? n * cap.h + (n - 1) * GAP : cap.h,
            },
            at = (l: number): Box => ({ ...size, x: cx + Math.cos(t) * l, y: cy + Math.sin(t) * l });
          /* 楽器の輪郭のすぐ外まで離す */
          let lo = 0,
            hi = 480;
          for (let i = 0; i < 8; i++) {
            const mid = (lo + hi) / 2;
            if (apart(at(mid), own.h) < 12) lo = mid;
            else hi = mid;
          }
          for (const more of [0, 12, 26, 44]) {
            const b = at(hi + more);
            if (b.x < b.w / 2 + 6 || b.x > w - b.w / 2 - 6 || b.y < b.h / 2 + 6 || b.y > h - b.h / 2 - 6) continue;
            const q = nearest([b.x, b.y], own.h),
              base =
                more * 1.5 +
                (up ? 3 : 0) +
                (before === undefined || before === turn ? 0 : 14) +
                Math.hypot(b.x - q[0], b.y - q[1]) * 0.3,
              limit: number = (best?.cost ?? Number.POSITIVE_INFINITY) - base;
            if (limit <= 0) continue;
            const cost: number = base + judge(id, b, q, limit);
            if (!best || cost < best.cost) best = { cost, b, q, turn, up };
          }
        }
      this.put(slot, best);
      if (!best) continue;
      done.push(best.b);
      this.turn.set(id, best.turn);
    }
  }
  private put({ el, line }: { el: HTMLElement; line: SVGLineElement }, at: Pick | null): void {
    el.hidden = !at;
    line.style.display = at ? '' : 'none';
    if (!at) return;
    const { b, q, up } = at,
      clamp = (v: number, c: number, r: number) => Math.max(c - r, Math.min(c + r, v));
    el.classList.toggle('drm-up', up);
    el.style.transform = `translate(${Math.round(b.x - b.w / 2)}px,${Math.round(b.y - b.h / 2)}px)`;
    /* 線は四角の縁から引く */
    for (const [k, v] of [
      ['x1', clamp(q[0], b.x, b.w / 2 - 6)],
      ['y1', clamp(q[1], b.y, b.h / 2 - 2)],
      ['x2', q[0]],
      ['y2', q[1]],
    ] as const)
      line.setAttribute(k, v.toFixed(1));
  }
}
