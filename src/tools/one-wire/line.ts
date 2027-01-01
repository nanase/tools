/**
 * データ線の電圧とマイコンの動作。単位は sensor.ts と同じ。
 * 線につながるものを「電圧 E へ抵抗 R でつながる接続」として足し、DT ごとに指数関数の厳密解で進める
 */
import { R_CHARGE, type Sensor, V_DIODE, VDD } from './sensor';

export const DT = 0.5;
/** プルアップ抵抗・強いプルアップ・Low を出力するマイコンとセンサの抵抗 */
export const R_PULLUP = 4.7;
const R_STRONG = 0.02,
  R_MASTER = 0.025,
  R_SENSOR = 0.1;
/** 静電容量: ケーブル 1 m・センサ 1 台・基板の配線 */
export const C_PER_M = 0.05;
const C_SENSOR = 0.025,
  C_BOARD = 0.03;
/** マイコンが 1 と読む境目（仮定の値） */
const V_MASTER = 3;

/** マイコンの側の時間 */
export const T_MASTER = {
  /** 1 ビット */
  slot: 70,
  /** 0 を送るときの Low */
  low0: 60,
  /** 1 を送るときと、読み取りを始めるときの Low */
  low1: 6,
  /** ビットを読み取る時刻 */
  read: 15,
  resetLow: 480,
  /** プレゼンスパルスを読み取る時刻 */
  presence: 550,
  reset: 960,
  /** 測定の 750 ms のうち計算する時間。測定値はここで決まる */
  convert: 2000,
  /** 測定の後の待機 */
  settle: 20,
} as const;

export interface LineOptions {
  /** ケーブルの長さ [m] */
  len: number;
  /** プルアップ抵抗。省くと R_PULLUP */
  pullup?: number;
  /** 測定中に強いプルアップを使うか。省くと使う */
  strong?: boolean;
}

export class Line {
  t = 0;
  v = VDD;
  /** マイコンが Low を出力しているか */
  low = false;
  /** 強いプルアップを使っているか */
  strong = false;
  private readonly c: number;
  private readonly pullup: number;
  private readonly useStrong: boolean;

  /** @param tap 1 刻み進むたびに呼ぶ */
  constructor(
    o: LineOptions,
    readonly sensors: readonly Sensor[],
    private readonly tap?: () => void,
  ) {
    this.c = C_PER_M * o.len + C_SENSOR * sensors.length + C_BOARD;
    this.pullup = o.pullup ?? R_PULLUP;
    this.useStrong = o.strong ?? true;
  }

  private step(): void {
    let g = 1 / this.pullup,
      i = VDD / this.pullup;
    if (this.strong) {
      g += 1 / R_STRONG;
      i += VDD / R_STRONG;
    }
    if (this.low) g += 1 / R_MASTER;
    for (const s of this.sensors) {
      if (s.low) g += 1 / R_SENSOR;
      if (this.v - V_DIODE > s.vc) {
        g += 1 / R_CHARGE;
        i += (s.vc + V_DIODE) / R_CHARGE;
      }
    }
    const end = i / g;
    this.v = end + (this.v - end) * Math.exp((-DT * g) / this.c);
    for (const s of this.sensors) {
      s.power(this.v, DT);
      s.step(this.t, this.v);
    }
    this.t += DT;
    this.tap?.();
  }

  run(us: number): void {
    for (let n = Math.round(us / DT); n > 0; n--) this.step();
  }
  private pulse(us: number): void {
    this.low = true;
    this.run(us);
    this.low = false;
  }
  /** リセットパルスを送る。プレゼンスパルスがあれば true */
  reset(): boolean {
    const { resetLow, presence, reset } = T_MASTER;
    this.pulse(resetLow);
    this.run(presence - resetLow);
    const seen = this.v < V_MASTER;
    this.run(reset - presence);
    return seen;
  }
  write(bit: number): void {
    const low = bit ? T_MASTER.low1 : T_MASTER.low0;
    this.pulse(low);
    this.run(T_MASTER.slot - low);
  }
  read(): number {
    const { low1, read, slot } = T_MASTER;
    this.pulse(low1);
    this.run(read - low1);
    const bit = this.v > V_MASTER ? 1 : 0;
    this.run(slot - read);
    return bit;
  }
  /** 測定が終わるまで待つ。計算するのは初めの 2 ms だけ。センサごとに、測定したかを返す */
  convert(): boolean[] {
    this.strong = this.useStrong;
    this.run(T_MASTER.convert);
    this.strong = false;
    const measured = this.sensors.map((s) => s.busy);
    for (const s of this.sensors) s.finish();
    this.run(T_MASTER.settle);
    return measured;
  }
}
