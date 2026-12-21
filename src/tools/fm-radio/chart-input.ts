/** 図の上の操作。B 局の印（周波数の差）と、アンテナの前後の位置を、横のドラッグと矢印キーで動かす */
import { clamp } from '@lib/num/clamp';
import { chartX, FINE_SPAN, RF_SPAN } from './charts';
import { keySteps } from './keys';
import { OFFSETS, offText } from './params';
import type { Setup } from './scenes';

/** B 局の印から、これより離れた所を押してもつかまない [px] */
const GRAB = 40;

/** 押した所から横にこれだけ動くまでは、ドラッグとみなさない [px] */
const SLOP = 4;

interface DragOptions {
  /** つかんだ所から印の中心まで [px]。null を返したら始めない */
  begin: (e: PointerEvent) => number | null;
  move: (e: PointerEvent, off: number) => void;
  /** 押した所へすぐ動かす。指では縦のスクロールと見分けるため、その場で離したときに動かす */
  jump: boolean;
}
/** 横のドラッグ。縦のスクロールで値が変わらないように、横に動かしたときだけ move を呼ぶ */
function drag(el: HTMLElement, { begin, move, jump }: DragOptions): void {
  let now: { id: number; off: number; x: number; y: number; on: boolean; still: boolean } | null = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const off = begin(e);
    if (off === null) return;
    const on = jump && e.pointerType !== 'touch';
    now = { id: e.pointerId, off, x: e.clientX, y: e.clientY, on, still: true };
    el.setPointerCapture(e.pointerId);
    if (on) move(e, off);
  });
  el.addEventListener('pointermove', (e) => {
    if (now?.id !== e.pointerId) return;
    const dx = Math.abs(e.clientX - now.x),
      dy = Math.abs(e.clientY - now.y);
    if (Math.max(dx, dy) >= SLOP) now.still = false;
    if (dx >= SLOP && dx > dy) now.on = true;
    if (now.on) move(e, now.off);
  });
  el.addEventListener('pointerup', (e) => {
    if (now?.id !== e.pointerId) return;
    if (jump && !now.on && now.still) move(e, now.off);
    now = null;
  });
  el.addEventListener('pointercancel', (e) => {
    if (now?.id === e.pointerId) now = null;
  });
}

/** キーで動かす。n は刻みの数（keys.ts） */
function keys(el: HTMLElement, fn: (n: number) => void): void {
  el.addEventListener('keydown', (e) => {
    const n = keySteps(e);
    if (!n) return;
    e.preventDefault();
    fn(n);
  });
}

/** 電波のスペクトルの、B 局の印 */
export class OffsetInput {
  constructor(
    private readonly el: HTMLCanvasElement,
    private readonly setup: () => Setup,
    private readonly onMove: () => void,
  ) {
    drag(el, {
      jump: false,
      begin: (e) => {
        const { tx2 } = setup(),
          { x, w } = chartX(el, e),
          at = w / 2 + (tx2.off / 1000 / RF_SPAN) * (w / 2);
        return tx2.on && Math.abs(x - at) <= GRAB ? at - x : null;
      },
      move: (e, off) => {
        const { x, w } = chartX(el, e);
        this.put(clamp(Math.round(((x + off - w / 2) / (w / 2)) * RF_SPAN), 0, 200));
      },
    });
    keys(el, (n) => {
      const { tx2 } = setup();
      if (!tx2.on) return;
      const now = tx2.off / 1000,
        i = OFFSETS.findIndex((v) => v >= now);
      this.put(OFFSETS[clamp(i + (n > 0 && OFFSETS[i] > now ? n - 1 : n), 0, OFFSETS.length - 1)]);
    });
  }
  private put(khz: number): void {
    this.setup().tx2.off = Math.round(khz * 1000);
    this.onMove();
  }
  sync(): void {
    const { tx2 } = this.setup();
    this.el.classList.toggle('b', tx2.on);
    this.el.tabIndex = tx2.on ? 0 : -1;
    this.el.setAttribute('aria-valuenow', String(tx2.off / 1000));
    this.el.setAttribute('aria-valuetext', offText(tx2.off));
    this.el.setAttribute('aria-disabled', String(!tx2.on));
  }
}

/** アンテナの前後の位置 */
export class FineInput {
  constructor(
    private readonly el: HTMLCanvasElement,
    private readonly setup: () => Setup,
    private readonly onMove: () => void,
  ) {
    drag(el, {
      jump: true,
      begin: () => 0,
      move: (e) => {
        const { x, w } = chartX(el, e);
        this.put((x / w) * 2 * FINE_SPAN - FINE_SPAN);
      },
    });
    keys(el, (n) => this.put(setup().fine + n / 10));
  }
  private put(m: number): void {
    this.setup().fine = clamp(m, -FINE_SPAN, FINE_SPAN);
    this.onMove();
  }
  sync(): void {
    const { fine } = this.setup();
    this.el.setAttribute('aria-valuenow', fine.toFixed(1));
    this.el.setAttribute('aria-valuetext', `${fine.toFixed(1)} m`);
  }
}
