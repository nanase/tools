/** 立体の図の筒の角度。図は実際よりずっと遅く回す */
import { TONES } from './spec';

const TAU = Math.PI * 2;
/** 図の動きは実際の何分の 1 か */
const SLOW = 200;

export class Turn {
  /** 2 本の軸の角度 */
  readonly at = [0.2, 0.1];
  /** ダイアフォンの往復の位置（往復の数で数える） */
  phase = 0;
  step(rps: number, piston: boolean, dt: number): void {
    const v = (rps / SLOW) * dt;
    if (piston) this.phase += v;
    else {
      this.at[0] += (v * TAU) % TAU;
      this.at[1] += ((v * TAU) % TAU) * TONES[1].r;
    }
  }
}
