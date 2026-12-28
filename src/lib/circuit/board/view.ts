/** 回路の立体を見る視点。引くと回り、2 本指と Ctrl + ホイールで拡大する */

import type { V3 } from '@lib/gfx/mesh';
import { clamp } from '@lib/num/clamp';

const RAD = Math.PI / 180;
/** 最初の向き（方位・仰角）[rad] */
const HOME = { az: 3 * RAD, el: 52 * RAD };
/** 奥行きを伸ばす倍率。最初の視点で、画面の縦の間隔が回路図と同じになる */
export const KY = 1 / (Math.cos(HOME.az) * Math.sin(HOME.el));
/** 回路図の点と高さを世界の座標へ */
export const W = (x: number, y: number, z = 0): V3 => [x, y * KY, z];
/** 回せる仰角の範囲 [rad] と拡大の範囲 */
const EL = [32 * RAD, 88 * RAD] as const,
  ZOOM = [0.8, 4] as const;

/** 図に入れる範囲（回路図の座標） */
export interface Frame {
  /** 図の中心と、半分の大きさ */
  cx: number;
  cy: number;
  hw: number;
  hh: number;
  /** 向きを変えても図に収める範囲 [x0, y0, x1, y1] */
  fit: readonly [number, number, number, number];
  /** 基板の範囲 [x0, y0, x1, y1] */
  board: readonly [number, number, number, number];
  /** 向きを変えて fit が図に収まらなくなったときに、縮める下限（最初の向きの何倍か）。横に広い図で、部品が小さくなりすぎるのを防ぐ */
  least?: number;
}

type Axes = Pick<View, 'x' | 'y' | 'd'>;
const axes = (az: number, el: number): Axes => {
  const c = Math.cos(az),
    s = Math.sin(az),
    sp = Math.sin(el),
    cp = Math.cos(el);
  return { x: [c, s, 0], y: [-s * sp, c * sp, -cp], d: [-s * cp, c * cp, sp] };
};
/** 向き・大きさ・位置。保存しないので、ページを開くたびに最初の視点から始まる */
export class View {
  az = HOME.az;
  el = HOME.el;
  zoom = 1;
  /** 図の単位で動かした量 */
  px = 0;
  py = 0;
  /** 右・下・手前の向き（世界の座標）と、全体の倍率 */
  x: V3 = [1, 0, 0];
  y: V3 = [0, 1, 0];
  d: V3 = [0, 0, 1];
  k = 1;
  /** 最初の視点で図の中心にある、基板の上の点 */
  c: V3 = [0, 0, 0];
  /** 最初の向きで図に収まる倍率 */
  private fit0 = 1;
  /** 図の縦横比。測るまでは 0 で、渡された hw をそのまま使う */
  private ratio = 0;
  /** 変わるたびに増える番号 */
  stamp = 0;
  onChange: () => void = () => {};

  f: Frame;

  constructor(frame: Frame) {
    this.f = { ...frame };
    this.reframe(frame);
  }
  /** 図に入れる範囲を替える。向き・拡大・位置は変えない */
  reframe(frame: Frame): void {
    this.f = { ...frame };
    const { f } = this;
    if (this.ratio) f.hw = f.hh * this.ratio;
    const c = Math.cos(HOME.az),
      s = Math.sin(HOME.az),
      r = f.cy / Math.sin(HOME.el);
    this.c = [f.cx * c - r * s, f.cx * s + r * c, 0];
    this.refit();
  }
  /** 図の縦横比に、入れる範囲の幅を合わせる。回路は中央に置いたまま、左右の余白だけが変わる */
  aspect(w: number, h: number): void {
    if (!w || !h) return;
    this.ratio = w / h;
    this.f.hw = this.f.hh * this.ratio;
    this.refit();
  }
  private refit(): void {
    this.fit0 = this.scaleOf(axes(HOME.az, HOME.el));
    this.sync();
  }
  /** 収める範囲が図に入る倍率 */
  private scaleOf(a: Axes): number {
    const { fit, hw, hh } = this.f;
    let u = 0,
      v = 0;
    for (const x of [fit[0], fit[2]])
      for (const y of [fit[1], fit[3]]) {
        const X = x - this.c[0],
          Y = y * KY - this.c[1];
        u = Math.max(u, Math.abs(a.x[0] * X + a.x[1] * Y));
        v = Math.max(v, Math.abs(a.y[0] * X + a.y[1] * Y));
      }
    return Math.min(hw / u, hh / v);
  }
  get moved(): boolean {
    return (
      Math.abs(this.az - HOME.az) > 1e-3 ||
      Math.abs(this.el - HOME.el) > 1e-3 ||
      Math.abs(this.zoom - 1) > 1e-3 ||
      Math.hypot(this.px, this.py) > 0.5
    );
  }
  /** 文字の倍率。引いても小さくせず、寄ったら控えめに大きくする */
  get textScale(): number {
    return clamp(this.zoom ** 0.75, 1, 2.2);
  }
  private sync(): void {
    Object.assign(this, axes(this.az, this.el));
    this.k = this.zoom * Math.min(1, Math.max(this.f.least ?? 0, this.scaleOf(this) / this.fit0));
    /* 基板が図の外へ出きらないようにする */
    const lx = this.f.hw * Math.max(0, this.zoom - 0.6),
      ly = this.f.hh * Math.max(0, this.zoom - 0.6);
    this.px = clamp(this.px, -lx, lx);
    this.py = clamp(this.py, -ly, ly);
    this.stamp++;
    this.onChange();
  }
  /** 世界の点を図の座標（viewBox の左上が 0）へ */
  at(X: number, Y: number, Z: number): [number, number] {
    const { x, y, k, c, f } = this,
      a = X - c[0],
      b = Y - c[1];
    return [f.hw + this.px + k * (x[0] * a + x[1] * b), f.hh + this.py + k * (y[0] * a + y[1] * b + y[2] * Z)];
  }
  turn(az: number, el: number): void {
    this.az = Math.atan2(Math.sin(this.az + az), Math.cos(this.az + az));
    this.el = clamp(this.el + el, ...EL);
    this.sync();
  }
  move(dx: number, dy: number): void {
    this.px += dx;
    this.py += dy;
    this.sync();
  }
  /** 図の点 (x, y) を動かさずに f 倍にする */
  scale(f: number, x = this.f.hw, y = this.f.hh): void {
    const { hw, hh } = this.f,
      z = clamp(this.zoom * f, ...ZOOM),
      r = z / this.zoom;
    this.zoom = z;
    this.px = x - hw - (x - hw - this.px) * r;
    this.py = y - hh - (y - hh - this.py) * r;
    this.sync();
  }
  home(): void {
    Object.assign(this, { ...HOME, zoom: 1, px: 0, py: 0 });
    this.sync();
  }
}

/** 図の中の、つまみ・ボタンとの指の分け方 */
export interface Share {
  /** 指を置いた所の持ち主。つまみは slide、ボタンは press、どちらでもなければ null */
  own(e: Event): 'slide' | 'press' | null;
  /** つまみをつかんだ指を、2 本目の指が来たので視点に使う */
  yield(): void;
}

/**
 * ドラッグ・ホイール・キーを視点へつなぐ。つまみとボタンから始めた 1 本目の指には触れない。
 * 2 本目の指が来たら、つまみの上でも拡大にする。つまみは大きいので、2 本指の片方がよく乗る。
 * キーは el そのものにフォーカスがあるときだけ受け、中のつまみやボタンの矢印キーと取り合わない
 */
export function bindView(el: SVGSVGElement, view: View, on: Share): void {
  /** つまみをつかんでいる指 */
  let slide: [id: number, x: number, y: number] | null = null;
  const fingers = new Map<number, [number, number]>(),
    unit = () => (2 * view.f.hw) / el.getBoundingClientRect().width,
    local = (x: number, y: number): [number, number] => {
      const r = el.getBoundingClientRect(),
        u = unit();
      return [(x - r.left) * u, (y - r.top) * u];
    };
  const end = (e: PointerEvent) => {
    if (slide?.[0] === e.pointerId) slide = null;
    if (fingers.delete(e.pointerId) && !fingers.size) el.classList.remove('cb-turn');
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const own = on.own(e);
    if (slide) {
      const [id, x, y] = slide;
      slide = null;
      fingers.set(id, [x, y]);
      on.yield();
    } else if (own && !fingers.size) {
      if (own === 'slide') slide = [e.pointerId, e.clientX, e.clientY];
      return;
    }
    /* 視点に使う指を、呼ぶ側がつまみ・ボタンの操作として受けないようにする */
    if (own) e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    el.classList.add('cb-turn');
  });
  el.addEventListener('pointermove', (e) => {
    if (slide?.[0] === e.pointerId) slide = [e.pointerId, e.clientX, e.clientY];
    const last = fingers.get(e.pointerId);
    if (!last) return;
    /* 右クリックのメニューが出ると、離したことが届かない */
    if (!e.buttons) {
      end(e);
      return;
    }
    const dx = e.clientX - last[0],
      dy = e.clientY - last[1];
    if (fingers.size > 1) {
      const span = () => {
        const [a, b] = [...fingers.values()] as [[number, number], [number, number]];
        return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const };
      };
      const p = span();
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      const q = span(),
        u = unit();
      view.move((q.m[0] - p.m[0]) * u, (q.m[1] - p.m[1]) * u);
      if (p.d) view.scale(q.d / p.d, ...local(...q.m));
      return;
    }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (!dx && !dy) return;
    if (e.shiftKey) view.move(dx * unit(), dy * unit());
    else view.turn(dx * 0.006, dy * 0.005);
  });
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  /* Ctrl を押さないホイールはページをスクロールする */
  el.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      view.scale(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.01)), ...local(e.clientX, e.clientY));
    },
    { passive: false },
  );
  const ARROW: Partial<Record<string, [number, number]>> = {
    ArrowLeft: [1, 0],
    ArrowRight: [-1, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
  };
  el.addEventListener('keydown', (e) => {
    if (e.target !== el || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = ARROW[e.key];
    if (k) e.shiftKey ? view.move(k[0] * 20, k[1] * 20) : view.turn(k[0] * 0.1, k[1] * 0.08);
    else if (e.key === '+' || e.key === '=') view.scale(1.25);
    else if (e.key === '-') view.scale(0.8);
    else if (e.key === 'Home') view.home();
    else return;
    e.preventDefault();
  });
}
