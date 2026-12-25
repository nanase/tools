/** ばちの動き。音の時刻に頭が板へ届くように向かわせ、叩いた後は跳ね返す */
import type { Swing } from './scene';

interface Point {
  x: number;
  y: number;
  z: number;
}
interface Aim extends Point {
  /** 着く（出発した）時刻 [s] */
  t: number;
}
interface Hand extends Point {
  from: Aim;
  to: Aim | null;
}
/** 休む位置の高さと奥行き [mm] */
const REST = { y: 120, z: 190 };
export class Hands {
  private hands: Hand[] = [];
  /** 楽器を替えたとき、ばち n 本を幅 span の中に並べる */
  place(n: number, span: number, at = 0): void {
    const gap = Math.min(260, (span * 0.5) / n);
    this.hands = Array.from({ length: n }, (_, i) => {
      const x = at + (i - (n - 1) / 2) * gap;
      return { x, ...REST, from: { x, ...REST, t: 0 }, to: null };
    });
  }
  /** 時刻 t に p へ届くよう、手の空いている最も近いばちを向かわせる */
  reach(p: Point, t: number, now: number): void {
    const cost = (h: Hand): number =>
        Math.abs(h.x - p.x) + (h.to && h.to.t > now ? 5000 : 0) + (now - h.from.t < 0.09 ? 260 : 0),
      best = this.hands.reduce((a, h) => (cost(h) < cost(a) ? h : a));
    best.from = { x: best.x, y: best.y, z: best.z, t: now };
    best.to = { ...p, t };
  }
  /** 今すぐ p を叩く */
  strike(p: Point, now: number): void {
    const best = this.hands.reduce((a, h) => (Math.abs(h.x - p.x) < Math.abs(a.x - p.x) ? h : a));
    Object.assign(best, p);
    best.from = best.to = { ...p, t: now };
  }
  /** 向かっている途中のばちを休ませる */
  rest(now: number): void {
    for (const h of this.hands) if (h.to && h.to.t > now) h.to = null;
  }
  get moving(): boolean {
    return this.hands.some((h) => h.to || Math.abs(h.y - REST.y) > 1);
  }
  step(now: number, dt: number): Swing[] {
    return this.hands.map((h) => {
      const { from, to } = h;
      if (to && now < to.t) {
        const k = Math.min(1, Math.max(0, (now - from.t) / Math.max(0.03, to.t - from.t))),
          e = k * k * (3 - 2 * k);
        h.x = from.x + (to.x - from.x) * e;
        h.z = from.z + (to.z - from.z) * e;
        h.y = from.y + (to.y - from.y) * k ** 3 + 46 * Math.sin(Math.PI * k) * (1 - k);
      } else if (to) {
        const s = now - to.t;
        h.x = to.x;
        h.z = to.z;
        h.y = to.y + 62 * (1 - Math.exp(-s * 13));
        if (s > 0.6) h.to = null;
      } else {
        const k = 1 - Math.exp(-dt * 3);
        h.y += (REST.y - h.y) * k;
        h.z += (REST.z - h.z) * k * 0.6;
      }
      return { x: h.x, y: h.y, z: h.z, yaw: h.x / 2600 };
    });
  }
}
