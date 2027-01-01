/** 温度センサ DS18B20 の動作。時刻は µs、電圧は V、抵抗は kΩ、静電容量は nF、電流は mA（kΩ × nF = µs） */

/** 電源とプルアップ抵抗の先の電圧 */
export const VDD = 5;
/** センサがデータ線を Low・High と読む境目。その間は前の状態を保つ。High は寄生電源での規定 */
const V_LOW = 0.8,
  V_HIGH = 3;
/** 中のダイオードの電圧降下と直列の抵抗、電気をためるコンデンサ（仮定の値） */
export const V_DIODE = 0.3,
  R_CHARGE = 0.5;
const C_STORE = 0.8;
/** 待機中と測定中の消費電流 */
const I_IDLE = 0.0024,
  I_CONVERT = 1;
/** コンデンサの電圧がこれを下回ると、センサは再起動する（仮定の値） */
export const V_RESET = 1.8;
/** データ線が Low になってから、センサがビットを読み取るまでの時間。0 を送信するときに Low にする時間も同じ */
export const T_SENSOR = 30;
/** プレゼンスパルスが始まるまでの時間と、その長さ */
const T_PRESENCE_WAIT = 30,
  T_PRESENCE = 120;
/** この長さ以上の Low をリセットパルスとみなす */
const T_RESET_MIN = 380;
/** 電源投入の直後の測定値 */
const POWER_ON_TEMP = 85;

export const SKIP_ROM = 0xcc,
  MATCH_ROM = 0x55,
  CONVERT_T = 0x44,
  READ_SCRATCHPAD = 0xbe;

/** Maxim の CRC-8（x⁸ + x⁵ + x⁴ + 1。下位ビットから） */
export function crc8(bytes: readonly number[]): number {
  let c = 0;
  for (let v of bytes)
    for (let i = 0; i < 8; i++) {
      const odd = (c ^ v) & 1;
      c >>= 1;
      if (odd) c ^= 0x8c;
      v >>= 1;
    }
  return c;
}
/** 番号の 6 バイトに、DS18B20 を表す 28 と CRC を付けた ROM コード */
export const romOf = (serial: readonly number[]): number[] => {
  const a = [0x28, ...serial];
  return [...a, crc8(a)];
};
/** 送る順（下位ビットから）に並べたビット */
export const bitsOf = (bytes: readonly number[]): number[] =>
  bytes.flatMap((v) => Array.from({ length: 8 }, (_, i) => (v >> i) & 1));
export const byteOf = (bits: readonly number[]): number => bits.reduce((s, v, i) => s | (v << i), 0);
/** 温度を 1/16 °C 刻みの 2 バイトにする。[下位, 上位] */
export const tempBytes = (t: number): [number, number] => {
  const r = Math.round(t * 16) & 0xffff;
  return [r & 255, r >> 8];
};
/** 2 バイトの 2 の補数から温度へ */
export const tempOf = (lo: number, hi: number): number => ((((hi << 8) | lo) << 16) >> 16) / 16;

type State = 'idle' | 'rom' | 'match' | 'command' | 'send' | 'convert';

export class Sensor {
  /** コンデンサの電圧 */
  vc = VDD - V_DIODE;
  /** データ線を Low にしているか */
  low = false;
  /** 温度を測定しているか */
  busy = false;
  /** 今のビットで、読み取った値と送信した値。なければ null。ビットの始まりに begin() で消す */
  took: number | null = null;
  sent: number | null = null;
  private state: State = 'idle';
  private data = tempBytes(POWER_ON_TEMP);
  private high = true;
  private fellAt = 0;
  private readAt = -1;
  private endAt = -1;
  private convertAt = -1;
  /** プレゼンスパルスの始まりと終わり */
  private presence: readonly [number, number] | null = null;
  private got: number[] = [];
  private out: number[] = [];
  private n = 0;

  /**
   * @param rom ROM コードの 8 バイト
   * @param temp 測定する温度 [°C]
   * @param k 時間の個体差。センサの側の時間をすべて k 倍にする
   */
  constructor(
    readonly rom: readonly number[],
    readonly temp: number,
    readonly k = 1,
  ) {}

  /** リセットパルスを待たずに通信に加わっているか */
  get awake(): boolean {
    return this.state !== 'idle';
  }

  begin(): void {
    this.took = this.sent = null;
  }

  /** 測定を終え、測定値を確定させる */
  finish(): void {
    if (!this.busy) return;
    this.busy = false;
    this.data = tempBytes(this.temp);
    this.state = 'idle';
  }

  /** データ線の電圧 v のもとで、コンデンサの電圧を dt だけ進める */
  power(v: number, dt: number): void {
    const i = this.busy ? I_CONVERT : I_IDLE,
      from = v - V_DIODE;
    if (from > this.vc) {
      const end = from - i * R_CHARGE;
      this.vc = end + (this.vc - end) * Math.exp(-dt / (R_CHARGE * C_STORE));
    } else this.vc -= (i * dt) / C_STORE;
    if (this.vc < V_RESET) {
      this.vc = Math.max(0.3, this.vc);
      this.boot();
    }
  }

  private boot(): void {
    this.state = 'idle';
    this.low = this.busy = false;
    this.readAt = this.endAt = this.convertAt = -1;
    this.presence = null;
    this.data = tempBytes(POWER_ON_TEMP);
  }

  /** 時刻 t の電圧 v を見て、状態を進める */
  step(t: number, v: number): void {
    const was = this.high;
    if (v > V_HIGH) this.high = true;
    else if (v < V_LOW) this.high = false;
    if (was && !this.high) this.fall(t);
    if (!was && this.high && t - this.fellAt >= T_RESET_MIN && !this.low) this.restart(t);
    /* 測定は、命令の最後のビットが終わって High に戻ってから始める */
    if (this.convertAt === Number.POSITIVE_INFINITY && this.high) this.convertAt = t + 10;
    if (this.convertAt >= 0 && t >= this.convertAt) {
      this.convertAt = -1;
      this.busy = true;
    }
    if (this.presence && t >= this.presence[0]) {
      this.low = t < this.presence[1];
      if (!this.low) this.presence = null;
    }
    if (this.endAt >= 0 && t >= this.endAt) {
      this.low = false;
      this.endAt = -1;
    }
    if (this.readAt >= 0 && t >= this.readAt) {
      this.readAt = -1;
      this.take(this.high ? 1 : 0);
    }
  }

  /** リセットパルスの後。プレゼンスパルスを返し、ROM の命令を待つ */
  private restart(t: number): void {
    this.state = 'rom';
    this.got = [];
    this.readAt = this.endAt = -1;
    this.busy = false;
    const from = t + T_PRESENCE_WAIT * this.k;
    this.presence = [from, from + T_PRESENCE * this.k];
  }

  /** データ線が Low になった。送信中なら次のビットを出し、ほかは読み取る時刻を決める */
  private fall(t: number): void {
    this.fellAt = t;
    if (this.presence || this.state === 'idle' || this.state === 'convert') return;
    const at = t + T_SENSOR * this.k;
    if (this.state !== 'send') {
      this.readAt = at;
      return;
    }
    this.sent = this.out[this.n++] ?? 1;
    if (!this.sent) {
      this.low = true;
      this.endAt = at;
    }
  }

  private take(bit: number): void {
    this.took = bit;
    if (this.state === 'match') {
      if (bit !== bitsOf(this.rom)[this.n]) this.state = 'idle';
      else if (++this.n === 64) {
        this.state = 'command';
        this.got = [];
      }
      return;
    }
    this.got.push(bit);
    if (this.got.length < 8) return;
    const c = byteOf(this.got);
    this.got = [];
    this.n = 0;
    if (this.state === 'rom') this.state = c === SKIP_ROM ? 'command' : c === MATCH_ROM ? 'match' : 'idle';
    else if (c === CONVERT_T) {
      this.state = 'convert';
      this.convertAt = Number.POSITIVE_INFINITY;
    } else if (c === READ_SCRATCHPAD) {
      this.state = 'send';
      this.out = bitsOf(this.data);
    } else this.state = 'idle';
  }
}
