/** ターンテーブルとアーム: 回す・止める、針を下ろす・上げるの操作を、盤の角度と針の位置の動きにする */
import { Arm, ease, START } from './arm';
import type { Deck } from './deck';
import { radiusAt, SIDE, TIP_AT, TURN, timeAt } from './disc';
import type { Scene } from './player-gl';

export const RPM = { '33': 100 / 3, '45': 45, '78': 78 } as const;
export type RpmId = keyof typeof RPM;
/** 33 1/3 回転を 1 とした速さ */
const rateOf = (rpm: number): number => (rpm * 3) / 100;
/** 回り始める・止まるときと、回転数を変えたときの時定数 [s] */
const SPIN_UP = 0.45,
  CHANGE = 0.35;
/** 反りと中心のずれ。図での大きさと、溝の速さの揺れ（割合と mm） */
const WARP = 0.012,
  ECC = 3;

/** step が返すイベント。drop は針が下りた、end は片面が終わった */
export type TableEvent = 'drop' | 'end' | null;

export class Table {
  readonly arm = new Arm();
  readonly scene: Scene = {
    spin: 0,
    r: this.arm.r,
    lift: this.arm.lift,
    warp: 0,
    ecc: 0,
    scratch: false,
    dust: false,
    knob: 0,
  };
  /** 回しているか */
  on = false;
  rpm: number = RPM['33'];
  /** 次に針を下ろす所 [cm] */
  start = START;
  private warp = 0;
  private ecc = 0;

  constructor(private readonly deck: Deck) {}

  get down(): boolean {
    return this.deck.play.down;
  }
  get target(): number {
    return this.on ? rateOf(this.rpm) : 0;
  }
  /** 針を下ろしたか、下ろしに行くところか */
  get playing(): boolean {
    return this.down || this.arm.dropping;
  }
  motor(tau = SPIN_UP): void {
    this.deck.set({ rate: this.target, tau });
  }
  /** 盤を手で動かす。v は 33 1/3 回転を 1 とした速さ */
  push(v: number): void {
    this.deck.set({ rate: v, tau: v ? 0.015 : 0.02 });
  }
  speed(id: RpmId): void {
    this.rpm = RPM[id];
    this.motor(CHANGE);
  }
  turn(on: boolean): void {
    this.on = on;
    this.motor();
  }
  raise(): void {
    this.deck.set({ down: false });
    this.arm.hold();
  }
  /** r の所へ針を下ろす。省くと、いまの所（盤の外なら始まり） */
  lower(r = this.arm.over ? this.arm.r : this.start): void {
    this.raise();
    this.arm.drop(r);
  }
  /** 針を戻す */
  home(): void {
    this.raise();
    this.arm.rest();
  }
  warped(v: boolean): void {
    this.warp = +v;
    this.deck.set({ warp: v ? WARP : 0 });
  }
  shifted(v: boolean): void {
    this.ecc = v ? ECC / 10 : 0;
    this.deck.set({ ecc: v ? ECC : 0 });
  }

  /** 針が触れた位置の溝から始める。盤の角度と溝の位置をそろえる */
  private touch(r: number): void {
    const phase = (((this.scene.spin / (2 * Math.PI)) % 1) + 1) % 1,
      k = Math.max(0, Math.round(timeAt(r * 10) / TURN - phase));
    this.deck.seek((k + phase) * TURN);
    this.deck.set({ down: true });
  }
  step(dt: number, ready: boolean): TableEvent {
    const { scene: s, arm, deck } = this;
    s.warp = ease(s.warp, this.warp, 5, dt);
    s.ecc = ease(s.ecc, this.ecc, 5, dt);
    s.knob = ease(s.knob, this.on ? (this.rpm - 20) / 20 : 0, 8, dt);
    for (const [k, to] of [
      ['warp', this.warp],
      ['ecc', this.ecc],
    ] as const)
      if (Math.abs(s[k] - to) < 1e-4) s[k] = to;
    let event: TableEvent = null;
    if (this.down) {
      const t = deck.now();
      s.spin = (t / TURN) * 2 * Math.PI;
      arm.r = radiusAt(t) / 10 + s.ecc * Math.cos(s.spin - TIP_AT);
      arm.lift = 0;
      if (t >= SIDE) {
        this.turn(false);
        this.home();
        event = 'end';
      }
    } else {
      s.spin += (deck.rate * dt * 2 * Math.PI) / TURN;
      const r = arm.step(dt, ready);
      if (r !== null) {
        this.touch(r);
        event = 'drop';
      }
    }
    s.r = arm.r;
    s.lift = Math.abs(arm.lift - 0.35) < 1e-4 ? 0.35 : arm.lift;
    return event;
  }
}
