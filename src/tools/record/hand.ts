/** 図の上の操作: 盤を回す・針を動かす・視点を回す・拡大する */
import { clamp } from '@lib/num/clamp';
import { C, DISC_R, INNER, PIVOT, REST, TOP, tipAt } from './arm';
import { TURN } from './disc';
import type { PlayerView } from './player-gl';

type Grip = 'arm' | 'disc' | 'eye';
export interface HandOpts {
  view: PlayerView;
  /** 針先の、中心からの距離 [cm] */
  tip: () => number;
  /** ドラッグで視点を回すところまで拡大しているか */
  near: () => boolean;
  grab: (what: Grip) => void;
  /** 針を中心から r [cm] の所へ動かす */
  carry: (r: number) => void;
  /** 盤を手で回す速さ（33 1/3 回転で 1） */
  spin: (v: number) => void;
  turn: (dx: number, dy: number) => void;
  drop: (what: Grip) => void;
  /** 2 本の指の間が、始めの k 倍になった。start は指を置いたとき */
  pinch: (k: number, start: boolean) => void;
}
interface At {
  clientX: number;
  clientY: number;
}
/** 手で回す速さの上限と、動かさなくなってから止めるまでの時間 [ms] */
const FASTEST = 6,
  STILL_MS = 60;
/** 針をつかめる範囲 [px]。指では広くする */
const REACH = { mouse: 34, touch: 48 } as const;

export class Hand {
  private grip: { id: number; what: Grip; angle: number; time: number; x: number; y: number } | null = null;
  private readonly fingers = new Map<number, At>();
  private apart = 0;

  constructor(
    private readonly el: HTMLElement,
    private readonly o: HandOpts,
  ) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const type of ['pointerup', 'pointercancel'] as const)
      el.addEventListener(type, (e) => {
        this.fingers.delete(e.pointerId);
        if (this.fingers.size < 2) this.apart = 0;
        if (this.grip?.id === e.pointerId) this.release();
      });
    /* 指が盤か針に触れたときと 2 本指のときだけ、ページの送りを止める */
    el.addEventListener(
      'touchstart',
      (e) => {
        if ((e.target as Element).closest('button')) return;
        if (e.touches.length > 1 || (!o.near() && this.what(e.changedTouches[0], REACH.touch))) e.preventDefault();
      },
      { passive: false },
    );
  }

  /** 盤を押さえたまま動かしていない間は、盤を止める */
  tick(): void {
    if (this.grip?.what === 'disc' && performance.now() - this.grip.time > STILL_MS) this.o.spin(0);
  }

  private place(e: At): { x: number; y: number } {
    const b = this.el.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  }
  /** 盤面の上の、中心からの距離 [cm] と角度 */
  private polar(e: At, h: number): { r: number; a: number } {
    const { x, y } = this.place(e),
      p = this.o.view.pick(x, y, h);
    return { r: Math.hypot(p[0] - C[0], p[2] - C[2]), a: Math.atan2(p[2] - C[2], p[0] - C[0]) };
  }
  /** 触れたもの。針先とヘッドの真ん中の、どちらでも針をつかめる */
  private what(e: At, reach: number): 'arm' | 'disc' | null {
    const { x, y } = this.place(e),
      { view } = this.o,
      t = tipAt(this.o.tip()),
      ends = [
        view.at([t[0], TOP + 1, t[2]]),
        view.at([t[0] + (PIVOT[0] - t[0]) * 0.12, TOP + 2.2, t[2] + (PIVOT[2] - t[2]) * 0.12]),
      ];
    if (ends.some(([a, b]) => Math.hypot(a - x, b - y) < reach)) return 'arm';
    return this.polar(e, TOP).r < DISC_R ? 'disc' : null;
  }
  private span(): number {
    const [a, b] = [...this.fingers.values()];
    return Math.max(10, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
  }

  private down(e: PointerEvent): void {
    if ((e.target as Element).closest('button')) return;
    this.fingers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (this.fingers.size === 2) {
      if (this.grip) this.release();
      this.apart = this.span();
      this.o.pinch(1, true);
      return;
    }
    if (this.grip || this.fingers.size > 2) return;
    const what = this.o.near() ? 'eye' : this.what(e, e.pointerType === 'mouse' ? REACH.mouse : REACH.touch);
    if (!what) return;
    this.grip = { id: e.pointerId, what, angle: this.polar(e, TOP).a, time: e.timeStamp, x: e.clientX, y: e.clientY };
    this.el.setPointerCapture(e.pointerId);
    this.o.grab(what);
  }
  private move(e: PointerEvent): void {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (this.apart && this.fingers.size === 2) {
      this.o.pinch(this.span() / this.apart, false);
      return;
    }
    const g = this.grip;
    if (!g) {
      this.el.classList.toggle('rd-hold', this.o.near() || !!this.what(e, REACH.mouse));
      return;
    }
    if (e.pointerId !== g.id) return;
    if (g.what === 'arm') this.o.carry(clamp(this.polar(e, TOP + 2).r, INNER, REST));
    else if (g.what === 'eye') this.o.turn(e.clientX - g.x, e.clientY - g.y);
    else {
      const { a } = this.polar(e, TOP),
        d = (a - g.angle) / (2 * Math.PI),
        dt = Math.max(4, e.timeStamp - g.time) / 1000;
      this.o.spin(clamp(((d - Math.round(d)) * TURN) / dt, -FASTEST, FASTEST));
      g.angle = a;
      g.time = e.timeStamp;
    }
    g.x = e.clientX;
    g.y = e.clientY;
  }
  private release(): void {
    const g = this.grip;
    this.grip = null;
    if (g) this.o.drop(g.what);
  }
}
