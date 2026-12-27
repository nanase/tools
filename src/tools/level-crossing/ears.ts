/** 進行のイベントを、視点からの距離に合わせた音にする */
import { DIM, TRAIN } from './dims';
import type { Cam } from './gfx';
import { clamp } from './math';
import { reachOf } from './places';
import type { Hit, Sim } from './sim';
import { BEAT, railLevel, type Sound } from './sound';

/** 継ぎ目の打音を 1 とする速さ [m/s] */
const HIT = 70 / 3.6;
export class Ears {
  private cam: Cam = { eye: [0, 0, 0], at: [0, 1, 0], fov: 1 };
  /** 運転台で聞いている列車の番号。外なら -1 */
  private ride = -1;
  /** 遮断機のすぐ前で見ている */
  private close = false;
  /** 次の警報音までの時間 */
  private beat = 0;

  constructor(
    private readonly sim: Sim,
    private readonly snd: Sound,
  ) {}
  /** 聞く位置を視点に合わせる */
  at(cam: Cam, ride: number, close: boolean): void {
    this.cam = cam;
    this.ride = ride;
    this.close = close;
  }
  private far(x: number, y: number): number {
    return Math.hypot(this.cam.eye[0] - x, this.cam.eye[1] - y);
  }
  /** 警報音。映像が 2 倍速でも実際の速さで鳴らす */
  ring(dt: number): void {
    const { sim } = this;
    if (sim.alarm < 0) {
      this.beat = 0;
      return;
    }
    this.beat -= dt;
    if (this.beat > 0) return;
    this.beat = Math.max(0, this.beat + BEAT);
    /* 遮断が終わると小さくし、人が話している場面でも抑える */
    const v = (sim.th > 0.02 ? 0.95 : 0.5) * (sim.story === 'button' && sim.step >= 6 ? 0.5 : 1);
    this.snd.ding(v / (1 + (this.far(0, 0) / 42) ** 2));
  }
  horn(): void {
    const q = this.sim.trains[0];
    if (q) this.snd.horn(clamp(1 / (1 + (this.far(q.d * q.s, q.d * DIM.track) / 60) ** 2), 0.12, 1));
  }
  /** 車輪が継ぎ目を踏んだ音。t はこのフレームの中での時刻 [s] */
  joint(h: Hit, t: number): void {
    const amp = (h.v / HIT) ** 1.25,
      { eye: e, at } = this.cam;
    if (this.ride >= 0) {
      /* 運転台では、後ろの台車ほど小さく聞こえる */
      if (this.sim.trains[this.ride] === h.train)
        this.snd.joint(amp * railLevel(h.back) * 0.9, h.back, 0, t, h.k, true);
      return;
    }
    const d = Math.hypot(e[0] - h.x, e[1] - h.y, e[2]);
    if (d > 90) return;
    const f = [at[0] - e[0], at[1] - e[1]],
      l = Math.hypot(f[0], f[1]) || 1,
      side = ((h.x - e[0]) * f[1] - (h.y - e[1]) * f[0]) / l / Math.max(6, d);
    this.snd.joint(amp / (1 + (d / 7) ** 1.5), d, clamp(side * 0.8, -0.8, 0.8), t + d / 340, h.k, false);
  }
  /** 転がりの音とモータの音 */
  hum(): void {
    const { sim, ride } = this,
      x = this.cam.eye[0],
      gap = Math.min(
        999,
        ...sim.trains.map((q) => {
          const [a, b] = reachOf(q);
          return Math.max(0, a - x, x - b);
        }),
      ),
      near = ride >= 0 ? 0.6 : clamp(1 / (1 + (gap / 26) ** 2) - 0.004),
      v = sim.trains[Math.max(0, ride)]?.v ?? 0;
    this.snd.level(near, clamp(v / TRAIN.v), sim.motor && this.far(0, 0) < 30 ? (this.close ? 1 : 0.45) : 0);
  }
}
