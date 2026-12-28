/**
 * 想像図の奥の空。1 つの銀河が、どの向きから見てもブラックホールの真後ろを通るように、見ている向きに合わせて空の全体を回す。
 * 位置は、見る位置のまわりの向きで表す
 */
import { clamp } from '@lib/num/clamp';
import { add, cross, dot, spin, unit, type V3 } from './lens';
import { DEG } from './view';

/** 見る向きの、右・上・前 */
export interface Facing {
  r: V3;
  up: V3;
  f: V3;
}
/** 動きを減らす設定で、ボタンで順に替える位置 [°] */
const CALM = [9, 0, -9] as const;
/** 銀河が現れる位置と、ここまで遠ざかったら次を通す位置 [°] */
const ENTER = 46,
  LEAVE = 58;
/** 通り過ぎる速さ [°/秒]。真後ろの近くでは遅くする */
const pace = (b: number): number => 5.2 - 3.4 * Math.exp(-((b / 9) ** 2));

export class Passing {
  /** 空の写真の 3 つの軸 */
  axes: V3[] = (
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ] as const
  ).map((v) => spin(spin(v, [0, 1, 0], 0.5), [1, 0, 0], 0.3));
  /** 銀河の向き・進む向き・写真の上の向き */
  d: V3 = [0, 0, 1];
  private v: V3 = [1, 0, 0];
  private a: V3 = [0, 1, 0];
  /** 銀河の明るさ（0〜1）。位置を替える間は暗くする */
  lum = 0;
  /** 真後ろを過ぎたか */
  past = false;
  private drift: V3 | null = null;
  private again = false;
  private count = 0;
  private calmAt = 0;

  /** 銀河の、画面の中心からのずれ [°] */
  beta(at: Facing): number {
    return Math.acos(clamp(dot(this.d, at.f), -1, 1)) / DEG;
  }
  /** 銀河を、画面の中心から deg 度ずれた所に置く。通る線は、1 回ごとに傾きを替える */
  place(deg: number, at: Facing, tilt = this.count++ % 2 ? -14 : 14): void {
    const r = add(add([0, 0, 0], at.r, Math.cos(tilt * DEG)), at.up, Math.sin(tilt * DEG));
    this.d = unit(add(add([0, 0, 0], at.f, Math.cos(deg * DEG)), r, -Math.sin(deg * DEG)));
    this.v = unit(add(r, this.d, -dot(r, this.d)));
    this.a = cross(this.d, this.v);
    this.past = false;
  }
  /** 想像図に入る前の状態に戻す */
  reset(at: Facing, calm: boolean): void {
    this.lum = calm ? 1 : 0;
    this.count = 0;
    this.again = false;
    this.place(ENTER - 2, at);
  }
  /** もう一度通す。動きを減らす設定では、位置を替えるだけにする */
  pass(calm: boolean): void {
    if (calm) this.calmAt = (this.calmAt + 1) % CALM.length;
    else this.again = true;
  }
  /** 動きを減らす設定での位置に置く */
  rest(at: Facing): void {
    this.place(CALM[this.calmAt], at, 14);
    this.lum = 1;
  }
  /** dt 秒進める。slow は、説明を読んでいる間の遅さ */
  flow(dt: number, at: Facing, slow: number): void {
    const { f } = at,
      b = this.beta(at);
    if (b > LEAVE) {
      this.place(ENTER, at);
      this.lum = 0;
    }
    if (dot(this.v, f) < 0) this.past = true;
    else if (b > 12) this.past = false;
    /* 見る向きを変えても、真後ろを通るように進む向きを直す */
    if (!this.past && b > 1.5) {
      const e = 1 - Math.exp(-dt * 2),
        to = unit(add(f, this.d, -dot(f, this.d)));
      this.v = unit(add(add([0, 0, 0], this.v, 1 - e), to, e));
    }
    const w = pace(b) * DEG * dt * slow,
      n = unit(cross(this.d, this.v));
    this.turn(dt, n, w);
    this.d = unit(spin(this.d, n, w));
    const v = spin(this.v, n, w),
      a = spin(this.a, n, w);
    this.v = unit(add(v, this.d, -dot(v, this.d)));
    this.a = unit(add(a, this.d, -dot(a, this.d)));
    if (this.again) {
      this.lum -= dt * 3.2;
      if (this.lum > 0) return;
      this.place(24, at);
      this.lum = 0;
      this.again = false;
    } else this.lum = Math.min(1, this.lum + dt * 1.2);
  }
  /** 小さな銀河の空を回す。見る向きを変えた直後も、流れの向きが急に折れないようにならす */
  private turn(dt: number, n: V3, w: number): void {
    if (dt <= 0) return;
    const e = 1 - Math.exp(-dt * 2.5),
      to = add([0, 0, 0], n, w / dt);
    this.drift = this.drift ? add(add([0, 0, 0], this.drift, 1 - e), to, e) : to;
    const speed = Math.hypot(...this.drift);
    if (speed < 1e-6) return;
    const axis = unit(this.drift);
    this.axes = this.axes.map((c) => unit(spin(c, axis, speed * dt)));
  }
  /** 銀河の写真の、右・上・奥の向き */
  frame(): V3[] {
    return [cross(this.a, this.d), this.a, this.d];
  }
}
