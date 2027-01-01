/** マウスの動き。指の位置へ少し遅れて付いていき、持ち上げて中央へ運ぶこともできる。長さは mm */
import { clamp } from '@lib/num/clamp';
import { LIM, PAD } from './place';

/** 付いていく速さ [rad/s]（臨界減衰）と、計算の刻みの上限 [s] */
const OMEGA = 55;
const STEP = 0.004;
/** 持ち上げる高さと、運び始める高さ [mm]。運ぶ速さ [mm/s] */
const LIFT = 16;
const CLEAR = 12;
const CARRY = 330;
/** この高さまでは面に触れているとみなす */
const TOUCH = 0.8;

export class Drive {
  /** マウスの中心 */
  x: number = PAD[0];
  z: number = PAD[1];
  /** 面からの高さ */
  lift = 0;
  /** 指の位置 */
  tx: number = this.x;
  tz: number = this.z;
  private vx = 0;
  private vz = 0;
  /** 持ち上げて中央へ戻す手順。up: 持ち上げる。go: 運ぶ。down: 下ろす */
  private phase: 'up' | 'go' | 'down' | null = null;

  /** 持ち上げて中央へ戻している間か */
  get lifting(): boolean {
    return this.phase !== null;
  }
  get touching(): boolean {
    return this.lift < TOUCH;
  }
  /** 速さ [m/s] */
  get speed(): number {
    return Math.hypot(this.vx, this.vz) / 1000;
  }
  get still(): boolean {
    return (
      !this.lifting && this.lift === 0 && this.speed < 0.0002 && Math.hypot(this.tx - this.x, this.tz - this.z) < 0.01
    );
  }
  /** 指の位置が、動かせる範囲の端にあるか */
  get atEdge(): boolean {
    const { tx, tz } = this,
      e = 0.01;
    return tx <= LIM[0] + e || tx >= LIM[1] - e || tz <= LIM[2] + e || tz >= LIM[3] - e;
  }
  aim(x: number, z: number): void {
    this.tx = clamp(x, LIM[0], LIM[1]);
    this.tz = clamp(z, LIM[2], LIM[3]);
  }
  carryHome(): void {
    this.phase ??= 'up';
  }
  /** quick なら、運ぶ途中を見せずに中央へ移す（動きを減らす設定） */
  step(dt: number, quick = false): void {
    this.carry(dt, quick);
    for (let k = Math.max(1, Math.ceil(dt / STEP)), h = dt / k; k > 0; k--) {
      this.vx += (OMEGA * OMEGA * (this.tx - this.x) - 2 * OMEGA * this.vx) * h;
      this.vz += (OMEGA * OMEGA * (this.tz - this.z) - 2 * OMEGA * this.vz) * h;
      this.x += this.vx * h;
      this.z += this.vz * h;
    }
    const goal = this.phase === 'up' || this.phase === 'go' ? LIFT : 0;
    this.lift += (goal - this.lift) * Math.min(1, dt * 13);
    if (Math.abs(this.lift - goal) < 0.03) this.lift = goal;
  }
  private carry(dt: number, quick: boolean): void {
    if (this.phase === 'up' && this.lift > CLEAR) this.phase = 'go';
    if (this.phase === 'go') {
      const [hx, hz] = PAD,
        dx = hx - this.tx,
        dz = hz - this.tz,
        l = Math.hypot(dx, dz),
        s = quick ? l : Math.min(l, CARRY * dt);
      if (l > 0.01) {
        this.tx += (dx / l) * s;
        this.tz += (dz / l) * s;
      }
      if (l < 0.5 && Math.hypot(hx - this.x, hz - this.z) < 1) {
        this.phase = 'down';
        this.tx = hx;
        this.tz = hz;
      }
    }
    if (this.phase === 'down' && this.lift === 0) this.phase = null;
  }
}
