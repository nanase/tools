/** 「演奏」での面の揺れ。少ない数の振動の形を、叩いた場所から決まる大きさで足す。音の計算とは別で、見える速さに遅くして描く */
import { HOLE, NR, NT } from './disc';
import { isPlate, type Piece, type PieceId } from './pieces';
import { besselJ, zerosJ } from './syn/bessel';

/** 面ごとの基本の高さ [Hz] と、減り方 [1/s] */
const BASE: Record<PieceId, readonly [number, number]> = {
  kick: [52, 14],
  snare: [237, 16],
  tom1: [212, 7],
  tom2: [181, 7],
  floor: [92, 3.6],
  hat: [58, 5],
  crash: [36, 1.6],
  ride: [38, 1.2],
};
/** 使う振動の形の数 */
const TOP = 26;

interface Mode {
  m: number;
  f: number;
  al: number;
  /** 半径の刻みごとの形 */
  J: Float64Array;
  /** 割合 r の所を叩いたときの、揺れの大きさ */
  gain: (r: number) => number;
}
export interface Wobble {
  r: number;
  th: number;
  v: number;
  /** 揺れの時刻と、減り方の時刻 [s] */
  swing: number;
  fade: number;
}
export class Plate {
  private readonly modes: Mode[] = [];
  private readonly f1: number;
  constructor(p: Piece) {
    const plate = isPlate(p),
      [f1, decay] = BASE[p.id],
      hole = plate ? HOLE : 0;
    this.f1 = f1;
    const add = (m: number, k: number, f: number, al: number, size: number) => {
      this.modes.push({
        m,
        f,
        al: decay * al,
        J: Float64Array.from({ length: NR + 1 }, (_, i) => besselJ(m, k * (hole + (1 - hole) * (i / NR)))),
        gain: (r) => besselJ(m, k * r) / (size * (m ? 1 : 2)),
      });
    };
    if (plate)
      for (let m = 0; m < 12; m++)
        for (let n = 0; n < 5; n++) {
          if (m + 2 * n < 2) continue;
          const k = (Math.PI / 2) * (m + 2 * n + 0.3),
            f = ((f1 * (m + 2 * n) ** 2) / 4) * (1 + 0.04 * Math.sin(m * 3.1 + n * 5.7));
          add(m, k, f, 0.6 + 0.4 * Math.sqrt(f / f1), 0.3 * besselJ(m, k) ** 2 + 0.02);
        }
    else
      for (let m = 0; m < 10; m++)
        for (const z of zerosJ(m, 15)) {
          const f = (f1 * z) / 2.405;
          add(m, z, f, m === 0 ? 1.4 : 0.6 + 0.25 * (f / f1), besselJ(m + 1, z) ** 2);
        }
    this.modes.sort((a, b) => a.f - b.f);
    this.modes.length = Math.min(this.modes.length, TOP);
  }
  /** 面の高さを out に書く。gain は見た目の大きさ [mm]。揺れが残っていれば true */
  field(out: Float32Array, hits: readonly Wobble[], gain: number): boolean {
    out.fill(0);
    const { f1 } = this;
    let live = false;
    for (const h of hits) {
      const rows = new Map<number, Float64Array>();
      for (const q of this.modes) {
        const a = (h.v * q.gain(h.r) * Math.exp(-q.al * h.fade) * Math.sin(2 * Math.PI * q.f * h.swing) * f1) / q.f;
        if (Math.abs(a) < 2e-4) continue;
        let R = rows.get(q.m);
        if (!R) {
          R = new Float64Array(NR + 1);
          rows.set(q.m, R);
        }
        for (let i = 0; i <= NR; i++) R[i] += a * q.J[i];
      }
      for (const [m, R] of rows) {
        live = true;
        spread(out, m, R, h.th, gain);
      }
    }
    return live;
  }
}
/** 周方向の波の数 m の形 R（半径の刻みごと）を、叩いた向き th から広げて引く。叩いた面は始めにへこむ */
export function spread(
  out: Float32Array,
  m: number,
  R: Float64Array | Float32Array,
  th: number,
  gain: number,
  from = 0,
): void {
  for (let k = 0; k < NT; k++) {
    const c = Math.cos(m * ((k / NT) * 2 * Math.PI - th)) * gain;
    for (let i = 0; i <= NR; i++) out[i * NT + k] -= R[from + i] * c;
  }
}
