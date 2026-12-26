/** 図の時計。一定の高さの音は計算どおりの正弦、曲は鳴っている音の一部を、遅くして動かす */

import { clamp } from '@lib/num/clamp';
import type { Pair } from '@lib/num/complex-pair';
import { type Box, driveOf, type State, solve, WOOFER } from './model';
import type { Snap } from './response';

const TAU = 2 * Math.PI;
/** ある時刻の動き */
export interface Now {
  /** コーンの動き [m]。前が正 */
  x: number;
  /** ポートから出る空気の量 [m³] */
  port: number;
  /** 電流 [A] */
  i: number;
  /** コーンとポートが押し出した空気の量。中音の大きさのときの振幅を 1 とする */
  front: number;
  flow: number;
  /** 箱の中の圧力 [Pa] */
  p: number;
}
export const REST: Now = { x: 0, port: 0, i: 0, front: 0, flow: 0, p: 0 };

const NICE = [5, 8, 10, 15, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1500];
/** 1 周期が 1.7 秒前後に見える遅さ */
export function slowOf(hz: number): number {
  const far = (v: number): number => Math.abs(Math.log(v / (hz * 1.7)));
  return NICE.reduce((a, b) => (far(b) < far(a) ? b : a));
}
const BOOST = [1, 1.5, 2, 3, 4, 5, 8, 10, 15, 20, 30, 50, 80, 100, 150, 200, 300, 500, 800, 1000, 1500, 2000];
/** 動きの倍率。box の振幅が mm に見える値。箱どうしの動きを比べられるように、box には箱に入れないユニットを渡す */
export function boostOf(hz: number, box: Box, mm: number): number {
  const x = Math.hypot(...solve(box, hz).x) * 1000;
  return BOOST.findLast((b) => b * x <= mm * 1.15) ?? 1;
}
/** 質量だけで決まる、中音でのコーンの加速度 [m/s²] */
function midAcc(box: Box): number {
  const f = 2000;
  return Math.hypot(...solve({ ...box, kind: 'open', edge: [1] }, f).x) * (TAU * f) ** 2;
}
const wave = (c: Pair, a: number): number => c[0] * Math.cos(a) - c[1] * Math.sin(a);

/** 一定の高さの音 */
export class Tone {
  private readonly s: State;
  private readonly w: number;
  /** 動きの大きさを front・flow にする倍率 */
  private readonly k: number;
  constructor(
    private readonly box: Box,
    hz: number,
  ) {
    this.s = solve(box, hz);
    this.w = TAU * hz;
    this.k = this.w ** 2 / midAcc(box);
  }
  /** 位相 a のときの動き。late は音が届くまでの遅れ [s] */
  at(a: number, late = 0): Now {
    const q = a - this.w * late,
      { s, k } = this,
      x = wave(s.x, q),
      port = wave(s.port, q);
    return { x, port, i: wave(s.i, q), front: x * k, flow: (port * k) / this.box.unit.sd, p: wave(s.p, q) };
  }
}

/** 鳴っている音から取った、短い部分の動き */
export class Clip {
  /** いちばん大きな電流を 1 とする倍率 */
  readonly gain: number;
  /** @param unit front・flow の 1 にあたるコーンの動き [m] */
  constructor(
    private readonly snap: Snap,
    private readonly box: Box,
    private readonly unit: number,
  ) {
    this.gain = 1 / snap.i.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-6);
  }
  get span(): number {
    return this.snap.n * this.snap.dt;
  }
  at(t: number, late = 0): Now {
    const { snap: s, box, unit } = this,
      u = clamp((t - late) / s.dt, 0, s.n - 1.001),
      i = Math.floor(u),
      f = u - i,
      g = (a: Float32Array): number => a[i] * (1 - f) + a[i + 1] * f,
      x = g(s.x),
      port = g(s.port);
    return { x, port, i: g(s.i), front: x / unit, flow: port / box.unit.sd / unit, p: g(s.p) };
  }
}

/** 電池をつないだユニット。質量とばねと電磁ブレーキの式を、短い時間ごとに解く */
export class Cell {
  private x = 0;
  private v = 0;
  reset(): void {
    this.x = this.v = 0;
  }
  /** 電圧 volts [V] をつないだまま dt [s] 進める */
  step(volts: number, dt: number): Now {
    const { fs, qms, re } = WOOFER,
      w = TAU * fs,
      { mms, bl } = driveOf(WOOFER),
      n = Math.max(1, Math.ceil(dt / 5e-5)),
      k = dt / n;
    let i = 0;
    for (let q = 0; q < n; q++) {
      i = (volts - bl * this.v) / re;
      this.v += k * ((bl * i) / mms - w * w * this.x - (w / qms) * this.v);
      this.x += k * this.v;
    }
    return { ...REST, x: this.x, i, front: this.v * 3.2 };
  }
}
