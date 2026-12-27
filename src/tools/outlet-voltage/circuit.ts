/** 図の配線の状態。方式・もしも・家電のオン・オフ・防ぐしくみから、各所の電圧と電流を出す */
import { add, approach, type Phasor, rms, scale, sub, sum, ZERO } from './phasor';
import {
  floatingNeutral,
  gradeOf,
  type Hot,
  type Leak,
  leakOf,
  leakShift,
  motorCurrent,
  SYSTEMS,
  type System,
  type SystemKey,
  voltageOf,
  type Wire,
} from './supply';

/** もしも。cut は中性線が切れる、mis はつなぎ間違い、leak は漏電 */
export type Fault = 'none' | 'cut' | 'mis' | 'leak';
export type Appliance = 'lamp' | 'heater' | 'tv' | 'aircon' | 'fan';
/** 部屋の番号 */
export type RoomIndex = 0 | 1 | 2;
export const ROOMS: readonly RoomIndex[] = [0, 1, 2];

/** 部屋の家電と、コンセントの 2 つの穴につながる線 */
export interface Room {
  appliance: Appliance;
  watts: number;
  hot: Hot;
  back: Wire;
  /** 定格の電圧 [V] */
  nominal: number;
}
export const APPLIANCE: Readonly<Record<Appliance, string>> = {
  lamp: '電球',
  heater: 'ストーブ',
  tv: 'テレビ',
  aircon: 'エアコン',
  fan: '送風機',
};
const roomsOf = ({ nominal, line }: System, third: Room): readonly Room[] => [
  { appliance: 'lamp', watts: 10, hot: 'L1', back: 'N', nominal },
  { appliance: 'heater', watts: 1000, hot: 'L2', back: 'N', nominal },
  { ...third, nominal: third.back === 'N' ? nominal : line },
];
const AIRCON: Room = { appliance: 'aircon', watts: 700, hot: 'L1', back: 'L2', nominal: 0 };
const ROOM_SETS: Readonly<Record<SystemKey, readonly Room[]>> = {
  jp: roomsOf(SYSTEMS.jp, AIRCON),
  v: roomsOf(SYSTEMS.v, { appliance: 'fan', watts: 750, hot: 'L1', back: 'L2', nominal: 0 }),
  us: roomsOf(SYSTEMS.us, AIRCON),
  eu: roomsOf(SYSTEMS.eu, { appliance: 'tv', watts: 150, hot: 'L3', back: 'N', nominal: 0 }),
};

/** つなぎ間違いの部屋と、漏電の部屋 */
export const MIS_ROOM = 0;
export const LEAK_ROOM = 1;

/** テスタの棒を置ける所: 変圧器の端子（t…）、コンセントの活線の穴（o…L）ともう片方の穴（o…N）、外箱、大地 */
export type Terminal = `t${Wire}` | `o${RoomIndex}${'L' | 'N'}` | 'case' | 'ground';

/** 中性線欠相保護が切れる電圧 [V] と、切れるまでの時間 [秒] */
const GUARD_VOLTS = 135;
const GUARD_SEC = 1;
/** 中性線の電圧を目で追えるように、計算の値へ近づける時定数 [秒] */
const EASE_TAU = 0.16;
/** 過電圧の倍率を時間で足した値がこれを超えると、家電が壊れる [秒]。2 倍なら 3.5 秒 */
const BREAK_AT = 7;

/** 時間を進めた間に起きたこと。trip は中性線欠相保護が切れた、broken は家電が壊れた */
export type Happening = '' | 'trip' | 'broken';

export class Circuit {
  system: SystemKey = 'jp';
  fault: Fault = 'none';
  readonly on: [boolean, boolean, boolean] = [true, true, true];
  earth = true;
  elb = false;
  /** 中性線欠相保護があるか */
  guard = false;
  /** 人がストーブの外箱に触れているか */
  touch = false;
  /** 人の足もとの床がぬれているか */
  wet = false;
  /** 過電圧で壊れた家電 */
  readonly broken: [boolean, boolean, boolean] = [false, false, false];
  /** 家電ごとの、過電圧の倍率を時間で足した値 [秒] */
  private readonly strain: [number, number, number] = [0, 0, 0];
  /** 切れたブレーカ */
  tripped: '' | 'elb' | 'mcb' | 'guard' = '';
  readonly probe: { red: Terminal; black: Terminal } = { red: 'o0L', black: 'o0N' };
  /** 家の中性線の電圧。変化を目で追えるように、少し遅れて動く */
  private neutral: Phasor = ZERO;
  /** 過電圧が続いている時間 [秒] */
  private overSec = 0;

  get supply(): System {
    return SYSTEMS[this.system];
  }
  get rooms(): readonly Room[] {
    return ROOM_SETS[this.system];
  }
  /** 遮断器が切れる前の漏電の値 */
  get leak(): Leak {
    return leakOf(this.supply, this);
  }
  /** 漏電が続いているか */
  get leaking(): boolean {
    return this.fault === 'leak' && !this.tripped;
  }

  /** 部屋のコンセントのもう片方の穴につながっている線。つなぎ間違いなら L2 になる */
  backOf(i: RoomIndex): Wire {
    return this.fault === 'mis' && i === MIS_ROOM ? 'L2' : this.rooms[i].back;
  }
  /** 家の中の線の電圧（変圧器の中性点から見る） */
  private indoor(w: Wire): Phasor {
    return w === 'N' ? this.neutral : voltageOf(this.supply, w);
  }
  /** 部屋のコンセントの電圧 */
  roomVoltage(i: RoomIndex): Phasor {
    return this.tripped ? ZERO : sub(this.indoor(this.rooms[i].hot), this.indoor(this.backOf(i)));
  }
  roomGrade(i: RoomIndex) {
    return gradeOf(rms(this.roomVoltage(i)), this.rooms[i].nominal);
  }

  /** 家電が電流を通すか */
  works(i: RoomIndex): boolean {
    return this.on[i] && !this.broken[i];
  }
  /** 過電圧がかかっている家電が、壊れるまでにどこまで進んだか（0〜1）。壊れたら 1 */
  damage(i: RoomIndex): number {
    return this.broken[i] ? 1 : Math.min(1, this.strain[i] / BREAK_AT);
  }

  /** 大地から見た電源全体のずれ */
  private get shift(): Phasor {
    return this.leaking ? leakShift(this.supply, this.rooms[LEAK_ROOM].hot, this.leak) : ZERO;
  }
  /** 大地から見た、家の中性線の電圧 */
  get neutralToGround(): Phasor {
    return this.tripped ? ZERO : add(this.neutral, this.shift);
  }
  /** 大地から見た、ストーブの外箱の電圧 */
  private get caseVoltage(): Phasor {
    const s = this.supply;
    /* アースも中性線につなぐ方式では、中性線の電圧が外箱にも出る */
    if (this.fault === 'cut' && !s.toGround && this.earth) return this.neutral;
    if (!this.leaking) return ZERO;
    return scale(voltageOf(s, this.rooms[LEAK_ROOM].hot), Math.min(1, this.leak.volts / s.nominal));
  }
  /** 大地から見た、棒を置ける所の電圧 */
  potential(t: Terminal): Phasor {
    if (t === 'case') return this.caseVoltage;
    if (t === 'ground') return ZERO;
    if (t[0] === 't') return add(voltageOf(this.supply, t.slice(1) as Wire), this.shift);
    if (this.tripped) return ZERO;
    const i = Number(t[1]) as RoomIndex;
    return add(this.indoor(t[2] === 'L' ? this.rooms[i].hot : this.backOf(i)), this.shift);
  }
  /** テスタの 2 本の棒の間の電圧 */
  get measured(): Phasor {
    return sub(this.potential(this.probe.red), this.potential(this.probe.black));
  }

  /** 家電に流れる電流 */
  private applianceCurrent(i: RoomIndex): Phasor {
    const r = this.rooms[i];
    return this.works(i) ? scale(this.roomVoltage(i), r.watts / r.nominal ** 2) : ZERO;
  }
  /** 三相の送風機の線に流れる電流 */
  motorCurrent(w: Hot): Phasor {
    return this.works(2) && !this.tripped ? motorCurrent(this.supply, w, this.rooms[2].watts) : ZERO;
  }
  /** 外箱へ漏れる電流。図の点の動きが速くなりすぎないように、30 A を上限にする */
  get leakCurrent(): Phasor {
    if (!this.leaking) return ZERO;
    const s = this.supply;
    return scale(voltageOf(s, this.rooms[LEAK_ROOM].hot), Math.min(30, this.leak.amps) / s.nominal);
  }
  /** 部屋へ活線で入る電流。漏れる分を含む */
  hotCurrent(i: RoomIndex): Phasor {
    const c = this.applianceCurrent(i);
    return i === LEAK_ROOM ? add(c, this.leakCurrent) : c;
  }
  /** 部屋へもう片方の線で入る電流 */
  backCurrent(i: RoomIndex): Phasor {
    return scale(this.applianceCurrent(i), -1);
  }
  /** 引き込み線に流れる電流 */
  serviceCurrent(w: Wire): Phasor {
    return sum(
      ROOMS.flatMap((i) => {
        const r = this.rooms[i];
        if (r.appliance === 'fan') return w === 'N' ? [] : [this.motorCurrent(w)];
        return [...(r.hot === w ? [this.hotCurrent(i)] : []), ...(this.backOf(i) === w ? [this.backCurrent(i)] : [])];
      }),
    );
  }

  /** 落ち着いたときの、家の中性線の電圧 */
  private get neutralTarget(): Phasor {
    if (this.fault !== 'cut') return ZERO;
    return floatingNeutral(
      this.supply,
      ROOMS.filter((i) => this.rooms[i].back === 'N').map((i) => ({
        hot: this.rooms[i].hot,
        watts: this.works(i) ? this.rooms[i].watts : 0,
      })),
    );
  }
  /** 中性線の電圧を落ち着く値にする */
  settle(): void {
    this.neutral = this.neutralTarget;
  }

  /** 切れるブレーカを決め直す。切れたまま・つながったままから変わったら true */
  recheck(): boolean {
    const was = this.tripped;
    /* 切れた後は、入れ直す（tripped を空にする）まで電気を戻さない。中性線欠相保護だけは、外すと戻る */
    const held = was === 'guard' ? this.guard : !!was;
    this.tripped = held ? was : this.fault === 'leak' ? this.leak.trip : '';
    this.overSec = 0;
    return this.tripped !== was;
  }
  /** f に切り替える前に、棒を見どころへ移す。漏電の出入りだけで動かす。動かしたら true */
  aim(f: Fault): boolean {
    const { probe } = this;
    if (f === this.fault || (f !== 'leak' && (this.fault !== 'leak' || probe.red !== 'case'))) return false;
    Object.assign(probe, f === 'leak' ? { red: 'case', black: 'ground' } : { red: 'o0L', black: 'o0N' });
    return true;
  }
  setFault(f: Fault): void {
    this.aim(f);
    this.fault = f;
    this.touch = false;
    this.wet = false;
    this.tripped = '';
    this.repair();
  }
  /** 壊れた家電をすべて新しい物に替える */
  repair(): void {
    this.broken.fill(false);
    this.strain.fill(0);
  }
  /** 家電のオンとオフを切り替える。壊れていれば、新しい物に替えてオンにする */
  toggle(i: RoomIndex): void {
    this.on[i] = this.broken[i] || !this.on[i];
    this.broken[i] = false;
    this.strain[i] = 0;
    this.overSec = 0;
  }

  /** dt 秒進める */
  step(dt: number): Happening {
    this.neutral = approach(this.neutral, this.neutralTarget, dt, EASE_TAU);
    if (this.guardTrips(dt)) return 'trip';
    let happened: Happening = '';
    for (const i of ROOMS) {
      const over = this.works(i) && this.roomGrade(i) === 'over';
      this.strain[i] = over ? this.strain[i] + (dt * rms(this.roomVoltage(i))) / this.rooms[i].nominal : 0;
      if (this.strain[i] <= BREAK_AT) continue;
      this.broken[i] = true;
      happened = 'broken';
    }
    return happened;
  }
  /** 中性線欠相保護が、この dt 秒の間に切れるか */
  private guardTrips(dt: number): boolean {
    if (this.fault !== 'cut' || !this.guard || !this.supply.toGround || this.tripped) return false;
    const over = ROOMS.some((i) => this.rooms[i].back === 'N' && rms(this.roomVoltage(i)) > GUARD_VOLTS);
    this.overSec = over ? this.overSec + dt : 0;
    if (this.overSec <= GUARD_SEC) return false;
    this.tripped = 'guard';
    this.strain.fill(0);
    return true;
  }
}
