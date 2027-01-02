/**
 * フィラメントの温度。線に沿った 1 次元の熱の式を解く。
 *   ρm c A ∂T/∂t = I²ρ(T)/A − f π d ε(T) σ (T⁴ − T0⁴) − g (T^1.7 − T0^1.7) + ∂/∂x(k A ∂T/∂x)
 * 両端は室温の導入線につながるとみなす。交流の電圧は、実効値と同じ大きさの直流に置き換える
 */
import type { Lamp } from './lamp';
import { lumen, visible } from './light';
import { conductivity, DENSITY, emissivity, heatCapacity, resistivity, SB, T0 } from './tungsten';

/** 線を分ける数 */
const N = 81;
const G0 = T0 ** 1.7;

export interface Budget {
  /** 放射・封入ガス・両端へ出ていく熱 [W] */
  rad: number;
  gas: number;
  end: number;
  /** ガラスの外へ出る光束 [lm] と可視光 [W] */
  lm: number;
  vis: number;
}

export class Filament {
  /** 区間の中央の位置と長さ [m] */
  private readonly x: Float64Array;
  private readonly h: Float64Array;
  /** 断面積 [m²] と周の長さ [m] */
  private readonly area: number;
  private readonly rim: number;
  /** 区間ごとの温度 [K] */
  readonly T = new Float64Array(N).fill(T0);
  /** 電流 [A] */
  i = 0;
  private readonly g: number;

  /** gas は封入ガスがあるか */
  constructor(
    readonly lamp: Lamp,
    gas: boolean,
  ) {
    this.g = gas ? lamp.g : 0;
    this.area = (Math.PI / 4) * lamp.d ** 2;
    this.rim = Math.PI * lamp.d;
    /* 両端と中央を細かく分ける */
    const edge = Array.from({ length: N + 1 }, (_, k) => {
      const u = k / N;
      return (u - (0.92 * Math.sin(4 * Math.PI * u)) / (4 * Math.PI)) * lamp.len;
    });
    this.x = Float64Array.from({ length: N }, (_, k) => (edge[k] + edge[k + 1]) / 2);
    this.h = Float64Array.from({ length: N }, (_, k) => edge[k + 1] - edge[k]);
  }

  /** 抵抗 [Ω] */
  get r(): number {
    let r = 0;
    for (let k = 0; k < N; k++) r += (resistivity(this.T[k]) * this.h[k]) / this.area;
    return r;
  }
  /** 中央の温度と、最も高い温度 [K] */
  get mid(): number {
    return this.T[N >> 1];
  }
  get peak(): number {
    return this.T.reduce((a, t) => Math.max(a, t), 0);
  }

  /** 隣の区間との間の熱の通りやすさ [W/K] */
  private link(i: number, j: number): number {
    return (conductivity((this.T[i] + this.T[j]) / 2) * this.area) / (this.x[j] - this.x[i]);
  }
  /** 両端の導入線との間の熱の通りやすさ [W/K] */
  private ends(): [number, number] {
    const { T, x, area, lamp } = this;
    return [(conductivity(T[0]) * area) / x[0], (conductivity(T[N - 1]) * area) / (lamp.len - x[N - 1])];
  }

  /** v [V] をかけて dt 秒だけ進める。温度の変化は陰的に、熱の出入りは今の温度のまわりで線形にして解く */
  step(v: number, dt: number): void {
    const { T, h, area, rim, g, lamp } = this;
    const I = v / this.r;
    this.i = I;
    const [left, right] = this.ends();
    /* 三重対角の連立方程式。a が下、b が対角、c が上、d が右辺 */
    const [a, b, c, d] = [0, 1, 2, 3].map(() => new Float64Array(N));
    for (let k = 0; k < N; k++) {
      const t = T[k];
      const mass = (DENSITY * heatCapacity(t) * area * h[k]) / dt;
      const e = lamp.f * rim * h[k] * emissivity(t) * SB;
      const q = (I * I * resistivity(t) * h[k]) / area - e * (t ** 4 - T0 ** 4) - g * h[k] * (t ** 1.7 - G0);
      const dq = -4 * e * t ** 3 - 1.7 * g * h[k] * t ** 0.7;
      const lo = k ? this.link(k - 1, k) : left;
      const hi = k < N - 1 ? this.link(k, k + 1) : right;
      a[k] = k ? -lo : 0;
      c[k] = k < N - 1 ? -hi : 0;
      b[k] = mass - dq + lo + hi;
      d[k] = mass * t + q - dq * t + (k ? 0 : lo * T0) + (k < N - 1 ? 0 : hi * T0);
    }
    for (let k = 1; k < N; k++) {
      const w = a[k] / b[k - 1];
      b[k] -= w * c[k - 1];
      d[k] -= w * d[k - 1];
    }
    T[N - 1] = d[N - 1] / b[N - 1];
    for (let k = N - 2; k >= 0; k--) T[k] = (d[k] - c[k] * T[k + 1]) / b[k];
    for (let k = 0; k < N; k++) T[k] = Math.max(T0, T[k]);
  }

  /** 温度が落ち着くまで進める */
  settle(v: number): this {
    if (v <= 0) {
      this.T.fill(T0);
      this.i = 0;
      return this;
    }
    let last = 0;
    for (let k = 0; k < 400; k++) {
      this.step(v, k < 60 ? 0.004 : 0.03);
      const t = this.peak;
      if (k > 80 && Math.abs(t - last) < 0.02) break;
      last = t;
    }
    return this;
  }

  /** 線に沿った位置 u（0〜1）の温度 */
  at(u: number): number {
    const { x, T } = this;
    const p = u * this.lamp.len;
    let i = 1;
    while (i < N - 1 && x[i] < p) i++;
    const t = (p - x[i - 1]) / (x[i] - x[i - 1]);
    return Math.max(T0, T[i - 1] + (T[i] - T[i - 1]) * Math.min(1.5, Math.max(-1.5, t)));
  }

  /** 熱の行き先と光 */
  budget(): Budget {
    const { T, h, lamp, rim, g } = this;
    let [rad, gas, lm, vis] = [0, 0, 0, 0];
    for (let k = 0; k < N; k++) {
      const t = T[k];
      const face = lamp.f * rim * h[k];
      const e = face * emissivity(t) * SB * (t ** 4 - T0 ** 4);
      rad += e;
      gas += g * h[k] * (t ** 1.7 - G0);
      lm += face * lumen(t);
      vis += e * visible(t);
    }
    const [left, right] = this.ends();
    const out = 1 - lamp.glass;
    return { rad, gas, end: left * (T[0] - T0) + right * (T[N - 1] - T0), lm: lm * out, vis: vis * out };
  }
}
