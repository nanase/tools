/** フィルムを見る位置と倍率。写真の置き場は、全体を見る間は丸い窓の横（狭い画面では上）、拡大すると図の全面にする */
import { clamp } from '@lib/num/clamp';
import type { Look, Rect } from './film-gl';

/** 写真全体を見るときの幅と、そのとき収める高さ [µm]。上下の送り穴まで入れる */
export const WIDE = 39500;
const TALL = 36500;
/** いちばん寄ったときの幅 [µm] */
const CLOSE = 10;
/** 中心を動かせる範囲 [µm] */
const REACH = { x: 18500, y: 17000 };
/** 図の幅がこれより狭ければ、丸い窓を写真の下に置く [px] */
const NARROW = 620;

/** 拡大の段。幅 [µm] */
export const LEVELS = { all: WIDE, part: 7000, many: 150, one: 16 } as const;
export type Level = keyof typeof LEVELS;
/** 寄る速さと、広く引くときの速さ、幅を変える速さとその上限 [1/秒] */
const SPEED = { near: 13.4, wide: 9, zoom: 7.7, most: 9.6 } as const;
/** 幅 w に合う段。どの段からも離れていれば空にする */
export const levelOf = (w: number): Level | '' =>
  (Object.keys(LEVELS) as Level[]).find((l) => Math.abs(Math.log(LEVELS[l] / w)) < 0.1) ?? '';

export interface Layout {
  w: number;
  h: number;
  narrow: boolean;
  /** 全体を見るときの写真の置き場 */
  photo: Rect;
  /** 丸い窓の半径と中心 [px] */
  r: number;
  loupes: readonly [readonly [number, number], readonly [number, number]];
}
export function layoutOf(w: number, h: number): Layout {
  const narrow = w < NARROW,
    r = narrow ? Math.min(78, (w - 60) / 4) : Math.min(108, h * 0.2, w * 0.135),
    room = r * 2 + 56,
    x = w - r - 26;
  return {
    w,
    h,
    narrow,
    r,
    photo: { x: 0, y: 0, w: narrow ? w : w - room, h: narrow ? h - room : h },
    loupes: narrow
      ? [
          [w * 0.25, h - r - 34],
          [w * 0.75, h - r - 34],
        ]
      : [
          [x, h * 0.265 + 6],
          [x, h * 0.735 + 6],
        ],
  };
}

export class Camera {
  look: Look = { x: 0, y: 0, w: WIDE };
  private goal: Look | null = null;

  /** 拡大した度合い。0 で写真全体、1 で図の全面 */
  private get spread(): number {
    return clamp(Math.log(WIDE / this.look.w) / Math.log(4), 0, 1);
  }
  /** 写真全体と丸い窓を見せているか */
  get whole(): boolean {
    return this.spread < 0.5;
  }
  /** 写真を描く場所 */
  area(l: Layout): Rect {
    const k = this.spread,
      p = l.photo;
    return { x: 0, y: 0, w: p.w + (l.w - p.w) * k, h: p.h + (l.h - p.h) * k };
  }
  /** 1 px の長さ [µm] */
  scale(a: Rect): number {
    return this.look.w / Math.min(a.w, (a.h / TALL) * WIDE);
  }
  toPx(l: Layout, x: number, y: number): [number, number] {
    const a = this.area(l),
      s = this.scale(a);
    return [a.w / 2 + (x - this.look.x) / s, a.h / 2 + (y - this.look.y) / s];
  }
  toFilm(l: Layout, px: number, py: number): [number, number] {
    const a = this.area(l),
      s = this.scale(a);
    return [this.look.x + (px - a.w / 2) * s, this.look.y + (py - a.h / 2) * s];
  }

  /** 今いる段。寄っている途中は、行き先の段 */
  get level(): Level | '' {
    return levelOf((this.goal ?? this.look).w);
  }
  /** 続けて寄っていく先を決める */
  go(x: number, y: number, w: number): void {
    this.goal = { x, y, w };
  }
  /** dt 秒ぶん寄る。まだ動いていれば true。jump なら一度に着く */
  step(dt: number, jump: boolean): boolean {
    const { goal: g, look: c } = this;
    if (!g) return false;
    const rest = Math.log(g.w / c.w);
    if (jump || (Math.abs(rest) < 0.004 && Math.hypot(g.x - c.x, g.y - c.y) < g.w * 0.002)) {
      this.look = g;
      this.goal = null;
      return false;
    }
    /* 寄るときは、中心を先に合わせる */
    const k = 1 - Math.exp(-dt * (g.w < WIDE / 2 ? SPEED.near : SPEED.wide)),
      most = SPEED.most * dt;
    this.look = {
      x: c.x + (g.x - c.x) * k,
      y: c.y + (g.y - c.y) * k,
      w: Math.abs(rest) < 0.004 ? g.w : c.w * Math.exp(clamp(rest * (1 - Math.exp(-dt * SPEED.zoom)), -most, most)),
    };
    return true;
  }
  /** 引いて動かす [px] */
  pan(l: Layout, dx: number, dy: number): void {
    const s = this.scale(this.area(l));
    this.put(this.look.x - dx * s, this.look.y - dy * s, this.look.w);
  }
  /** 画面の点を動かさずに、見る幅を k 倍にする */
  zoom(l: Layout, k: number, px: number, py: number): void {
    const [x, y] = this.toFilm(l, px, py),
      w = clamp(this.look.w * k, CLOSE, WIDE);
    this.look = { ...this.look, w };
    const [x1, y1] = this.toFilm(l, px, py),
      /* 全体に戻ったら、真ん中へ寄せる */
      back = w >= WIDE ? 0 : 1;
    this.put((this.look.x + x - x1) * back, (this.look.y + y - y1) * back, w);
  }
  private put(x: number, y: number, w: number): void {
    this.goal = null;
    this.look = { x: clamp(x, -REACH.x, REACH.x), y: clamp(y, -REACH.y, REACH.y), w };
  }
}
