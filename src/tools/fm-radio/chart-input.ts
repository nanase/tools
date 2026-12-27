/** 図の上の操作。B 局のマーク（周波数の差）と、アンテナの前後の位置を、横のドラッグと矢印キーで動かす */
import { clamp } from '@lib/num/clamp';
import { drag, keys } from '@lib/radio/drag';
import { chartX, FINE_SPAN, RF_SPAN } from './charts';
import { OFFSETS, offText } from './params';
import type { Setup } from './scenes';

/** B 局のマークから、これより離れた位置を押してもつかまない [px] */
const GRAB = 40;

/** 電波のスペクトルの、B 局のマーク */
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
