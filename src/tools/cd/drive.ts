/** プレーヤーの状態と動き: 回転・読み取り部の移動・反りによる上下・レンズの追いかけ・読み取り */
import { BLUR_MAX, Reader } from './reader';
import { FIXED_RPM } from './speed-plot';
import { BIT } from './tracks';
import { R_OUT, radiusAt, rpmAt, SPEED, speedAt } from './travel';

export interface Settings {
  /** 再生位置 [分] */
  minute: number;
  /** 線速度を一定にするか。しなければ回転数を一定にする */
  steady: boolean;
  /** ふちの反り [mm] */
  warp: number;
  /** レンズがディスクを追いかけるか */
  servo: boolean;
  /** レンズを合わせる位置をわざとずらす量 [µm] */
  aim: number;
  /** ピットの高さ・トラックのずれ [µm] */
  depth: number;
  off: number;
}
/** 追いかけても残るピントのずれ [µm]。ふちで最大になる */
const RESIDUE = 0.8;
/** 読み取り部の動く速さ [mm/s] と、離れているほど速くする割合 [1/s] */
const SLED = 12,
  SLED_GAIN = 5;
const TAU = 2 * Math.PI;

export class Drive {
  readonly reader: Reader;
  /** 読み取り部の位置 [mm] と、ディスクの回った角度 [rad] */
  r: number;
  angle = 0.6;
  /** 読んでいる位置 [µm]。ピットの図の速さで進む */
  at = 62;

  constructor(readonly set: Settings) {
    this.r = radiusAt(set.minute * 60);
    this.reader = new Reader(set.depth, set.off);
    this.review();
  }
  get rpm(): number {
    return this.set.steady ? rpmAt(this.r) : FIXED_RPM;
  }
  /** 規格どおりの線速度を 1 とする速さ */
  get pace(): number {
    return speedAt(this.r, this.rpm) / SPEED;
  }
  get tilt(): number {
    return this.set.warp / R_OUT;
  }
  /** 読んでいる所のディスクが上下に動いた量 [mm] */
  gapAt(angle: number): number {
    return this.r * this.tilt * Math.cos(angle);
  }
  /** ピントのずれ [µm] */
  errAt(angle: number): number {
    const { servo, warp, aim } = this.set;
    if (!servo) return aim + this.gapAt(angle) * 1000;
    return aim + (warp ? RESIDUE * Math.sin(angle + 0.4) * (this.r / R_OUT) : 0);
  }
  /** 今のピントのずれ [µm] と、図に出せる範囲に収めた大きさ */
  get err(): number {
    return this.errAt(this.angle);
  }
  get blur(): number {
    return Math.min(BLUR_MAX, Math.abs(this.err));
  }
  /** レンズを上下させている量 [mm] */
  get lift(): number {
    return this.set.servo ? this.gapAt(this.angle) : 0;
  }
  /** 条件が変わったあと、1 回転の読み取りの結果を求め直す */
  review(): void {
    this.reader.set(this.set.depth, this.set.off);
    this.reader.survey((a) => this.errAt(a));
  }
  /** 今の角度のまま、少し前から読み直す（止めている間） */
  reread(): void {
    this.reader.restart(this.at / BIT, this.err);
  }
  /** 読み取り部を再生位置へ動かす。動いたら true */
  seek(dt: number, jump: boolean): boolean {
    const d = radiusAt(this.set.minute * 60) - this.r;
    if (Math.abs(d) < 1e-3) return false;
    this.r += jump ? d : Math.sign(d) * Math.min(Math.abs(d), dt * (SLED + Math.abs(d) * SLED_GAIN));
    return true;
  }
  /**
   * dt [s] だけ回して読む。spin は実際の回転に対する速さの割合。
   * 読む位置は実際の 100 万分の 1 の速さで進む（線速度 1 m/s を 1 µm/s とみなす）
   */
  turn(dt: number, spin: number): void {
    const from = this.angle,
      step = (this.rpm / 60) * TAU * dt * spin;
    this.angle = (from - step) % TAU;
    this.at += dt * this.pace * SPEED;
    this.reader.advance(this.at / BIT, (u) => this.errAt(from - step * u));
  }
}
