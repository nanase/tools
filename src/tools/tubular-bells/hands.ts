/** 2 本のハンマーの動き。音の時刻に頭が管の上端へ届くように向かわせ、叩いた後は引く */
import { nowS } from '@lib/num/clock';

export interface Point {
  x: number;
  y: number;
  z: number;
}
export interface Swing extends Point {
  /** 頭の軸に沿って、管から引いた距離 [mm] */
  back: number;
  /** 左手は −1、右手は 1 */
  side: number;
}
interface Hand extends Swing {
  /** 向かい始めた位置と時刻 [s] */
  from: Point & { back: number; t: number };
  /** 叩く位置と時刻。null は休んでいる */
  to: (Point & { t: number }) | null;
}
/** 叩いた後に引く距離 [mm] と、休むまでの時間 [s] */
const PULL = 95,
  HOLD = 1.1;
export class Hands {
  /** 休む位置の左右の幅の半分 [mm] */
  private wide = 482;
  private readonly hands: Hand[] = [-1, 1].map((side) => {
    const p = this.rest(side);
    return { ...p, from: { ...p, t: 0 }, to: null };
  });
  private rest(side: number): Swing {
    return { x: side * this.wide, y: side < 0 ? 20 : 60, z: 20, back: 60, side };
  }
  /** 図の幅に合わせて、休む位置を決める。狭い図では外へ出す */
  fit(w: number): void {
    this.wide = w < 620 ? 660 : 482;
  }
  /** x に最も近い、空いているハンマー。左右の手が交わりにくいように選ぶ */
  private near(x: number): Hand {
    const now = nowS(),
      cost = (h: Hand): number =>
        Math.abs(h.x - x) + (h.to && h.to.t > now - 0.12 ? 600 : 0) + (h.side * x < 0 ? 50 : 0);
    return this.hands.reduce((a, h) => (cost(h) < cost(a) ? h : a));
  }
  /** 時刻 t に p へ届くように向かわせる */
  reach(p: Point, t: number): void {
    const h = this.near(p.x);
    h.from = { x: h.x, y: h.y, z: h.z, back: h.back, t: nowS() };
    h.to = { ...p, t };
  }
  /** 今すぐ p を叩く */
  strike(p: Point): void {
    const h = this.near(p.x),
      t = nowS();
    Object.assign(h, p, { back: 0 });
    h.from = { ...p, back: 0, t };
    h.to = { ...p, t };
  }
  /** 向かっている途中のハンマーを休ませる */
  release(): void {
    const now = nowS();
    for (const h of this.hands) if (h.to && h.to.t > now) h.to = null;
  }
  /** 叩いているか、向かっているハンマー */
  get busy(): readonly Swing[] {
    return this.hands.filter((h) => h.to);
  }
  get all(): readonly Swing[] {
    return this.hands;
  }
  /** dt 秒進める。still なら途中の動きを省く。動いていれば true */
  step(now: number, dt: number, still: boolean): boolean {
    let on = false;
    for (const h of this.hands) {
      if (h.to && now < h.to.t) {
        if (!still) this.approach(h, h.to, now);
        on = true;
      } else if (h.to && now - h.to.t < HOLD) {
        const { x, y, z, t } = h.to;
        Object.assign(h, { x, y, z, back: still ? 0 : PULL * (1 - Math.exp(-(now - t) * 11)) });
        on = true;
      } else {
        h.to = null;
        on = this.settle(h, still ? 1 : 1 - Math.exp(-dt * 3.2)) || on;
      }
    }
    return on;
  }
  private approach(h: Hand, to: Point & { t: number }, now: number): void {
    const { from } = h,
      k = Math.min(1, Math.max(0, (now - from.t) / Math.max(0.03, to.t - from.t))),
      e = k * k * (3 - 2 * k);
    for (const q of ['x', 'y', 'z'] as const) h[q] = from[q] + (to[q] - from[q]) * e;
    h.back = from.back * (1 - k ** 3) + 70 * Math.sin(Math.PI * k) * (1 - k);
  }
  /** 休む位置へ割合 k だけ近づける。まだ離れていれば true */
  private settle(h: Hand, k: number): boolean {
    const r = this.rest(h.side);
    for (const q of ['x', 'y', 'z', 'back'] as const) h[q] += (r[q] - h[q]) * k;
    return Math.abs(h.x - r.x) + Math.abs(h.back - r.back) > 1;
  }
}
