/** 直前の 1 サイクル（720°）の筒内の様子。残像で、少し前の角度の姿を描くのに使う（DOM には依存しない） */

/** 1 点あたりの角度 [°] */
const STEP = 2;
const N = 720 / STEP;

export class CycleLog {
  private readonly pressure = new Float32Array(N);
  private readonly fire = new Uint8Array(N);
  private index(deg: number): number {
    return Math.floor((((deg % 720) + 720) % 720) / STEP) % N;
  }
  /** 角度 deg [°] での、筒内の圧力の大気との差 [kPa] と、燃えているか */
  record(deg: number, kPa: number, firing: boolean): void {
    const i = this.index(deg);
    this.pressure[i] = kPa;
    this.fire[i] = firing ? 1 : 0;
  }
  at(deg: number): { cylinder: number; spark: boolean } {
    const i = this.index(deg);
    return { cylinder: this.pressure[i], spark: this.fire[i] === 1 };
  }
}
