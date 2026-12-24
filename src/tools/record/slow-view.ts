/** 溝の図に出す時刻。盤が回っている間はゆっくり流し、ときどき鳴っている所へ移る */
import { radiusAt, speedAt } from './disc';
import type { Groove } from './groove';

/** 図の速さ（実際を 1 とする） */
export const SLOW = 1 / 1500;
/** 鳴っている所へ移る間隔と、移るのにかける時間 [s] */
const HOP = 2.4,
  FADE_S = 0.5;
/** 盤が回っていると見なす速さ */
const RUN = 0.2;
/** 音の切れ目を映さないように、直前のこの長さ [s] から溝がよく振れている所を選ぶ。調べる所の数と、1 か所で比べる点の間隔 [s] */
const BACK = 0.5,
  SPOTS = 25,
  STEP = 0.00015;

export class SlowView {
  t = 0;
  /** 移っている途中なら、前の時刻と移った割合 */
  from: { t: number; k: number } | null = null;
  private since = 0;
  private held = 0;
  /** 傷とほこりを順に見せるための番号 */
  private turn = 0;
  private soon = true;

  constructor(private readonly groove: Groove) {}

  /** 針が下りた・盤の状態を変えたとき。次の移動を待たずに行う */
  hurry(): void {
    this.soon = true;
  }
  /** 溝の図が出ていない間。いつも針の下に合わせておく */
  rest(now: number): void {
    this.t = this.held = now;
    this.from = null;
    this.since = 0;
    this.soon = true;
  }
  step(dt: number, now: number, rate: number, down: boolean): void {
    const run = Math.abs(rate) > RUN;
    if (run) {
      this.t += dt * SLOW * rate;
      this.since += dt;
      if (down && (this.since > HOP || this.soon)) this.hop(this.lively(now), 1.1 * SLOW * Math.abs(rate));
    } else if (!this.from && Math.abs(rate) < 0.01 && down && (this.soon || Math.abs(this.held - now) > 1e-3))
      /* 止まった所の溝を出す */
      this.hop(now, 90 / speedAt(radiusAt(now)));
    if (!this.from) return;
    this.from.k = Math.min(1, this.from.k + dt / FADE_S);
    if (run) this.from.t += dt * SLOW * rate;
    if (this.from.k >= 1) this.from = null;
  }
  /** now の直前で、溝がいちばんよく振れている所 */
  private lively(now: number): number {
    let best = now,
      most = -1;
    for (let k = 0; k < SPOTS; k++) {
      const t = Math.max(0, now - (k * BACK) / SPOTS);
      let sum = 0;
      for (const wall of [0, 1] as const)
        for (let i = -10; i < 10; i++)
          sum += Math.abs(this.groove.height(wall, t + (i + 1) * STEP) - this.groove.height(wall, t + i * STEP));
      if (sum > most * 1.02) {
        most = sum;
        best = t;
      }
    }
    return best;
  }
  /** 傷やほこりがあれば、それが lead 秒後に針へ届く所へ移る */
  private hop(now: number, lead: number): void {
    const s = this.groove.spot(now, this.turn++);
    this.from = { t: this.t, k: 0 };
    this.t = s === null ? now : Math.max(0, s - lead);
    this.held = now;
    this.since = 0;
    this.soon = false;
  }
}
