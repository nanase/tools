/**
 * 液晶の層の中の分子の向き。深さ z（0〜1）を N 等分し、弾性の力と電圧の力がつり合う向きへ、回転粘度の分だけ遅れて動く。
 * 値は 5CB（20 ℃）。出典は SOURCES.md
 */
export type Mode = 'tn' | 'ips';
/** 広がり・ねじれ・曲がりの弾性定数 k1〜k3 [N]、長い軸とそれに直角な向きの比誘電率 ep・es、回転粘度 g [Pa·s]、異常光と常光の屈折率 */
export const CB5 = { k1: 6.4e-12, k2: 3e-12, k3: 10e-12, ep: 19, es: 5.2, g: 0.077, ne: 1.726, no: 1.533 } as const;
/** 真空の誘電率 [F/m] */
export const E0 = 8.854e-12;
const D2R = Math.PI / 180;
export interface Kind {
  /** 層の厚さ [m] */
  d: number;
  /** 壁での傾き [rad]（0 が寝た向き）と、入口・出口の向き [rad] */
  lay: number;
  p0: number;
  p1: number;
  /** いちばん明るく（TN では暗く）する電圧 [V] */
  vmax: number;
  /** IPS の電極の間 [m] */
  gap?: number;
}
export const KIND: Record<Mode, Kind> = {
  /* 厚さ × 複屈折 = √3/2 × 550 nm */
  tn: { d: 476e-9 / 0.193, lay: 2 * D2R, p0: 0, p1: 90 * D2R, vmax: 3 },
  /* 分子が 45° 回ったときに半波長になる厚さより少し厚い */
  ips: { d: 310e-9 / 0.193, lay: 0, p0: 8 * D2R, p1: 8 * D2R, vmax: 2.5, gap: 6e-6 },
};
export const N = 24;

export class Cell {
  readonly th = new Float64Array(N + 1);
  readonly ph = new Float64Array(N + 1);
  v = 0;
  readonly k: Kind;
  constructor(readonly mode: Mode) {
    this.k = KIND[mode];
    const { lay, p0, p1 } = this.k;
    for (let i = 0; i <= N; i++) {
      this.th[i] = lay;
      this.ph[i] = p0 + ((p1 - p0) * i) / N;
    }
  }
  /** t [s] だけ進める */
  step(t: number): void {
    const { d } = this.k;
    const dz = d / N;
    const lim = (0.35 * CB5.g * dz * dz) / CB5.k3;
    const n = Math.max(1, Math.ceil(t / lim));
    for (let i = 0; i < n; i++) this.one(t / n, dz);
  }
  private readonly a = new Float64Array(N + 1);
  private readonly b = new Float64Array(N + 1);
  private one(dt: number, dz: number): void {
    const m = CB5;
    const { d, gap } = this.k;
    const { th, ph, a, b, v } = this;
    const de = m.ep - m.es;
    if (gap) {
      const e = v / gap;
      for (let i = 1; i < N; i++)
        a[i] =
          (m.k2 * (ph[i + 1] - 2 * ph[i] + ph[i - 1])) / dz / dz +
          E0 * de * e * e * Math.sin(Math.PI / 2 - ph[i]) * Math.cos(Math.PI / 2 - ph[i]);
      for (let i = 1; i < N; i++) ph[i] += (dt / m.g) * a[i];
      return;
    }
    const eps = (t: number): number => m.es + de * Math.sin(t) ** 2;
    let s = 0;
    for (let i = 0; i <= N; i++) s += (i % N ? 1 : 0.5) / eps(th[i]);
    const D = v / ((s * d) / N);
    const twist = this.k.p0 !== this.k.p1;
    for (let i = 1; i < N; i++) {
      const [si, c] = [Math.sin(th[i]), Math.cos(th[i])];
      const A = m.k1 * c * c + m.k3 * si * si;
      const dA = 2 * (m.k3 - m.k1) * si * c;
      const t1 = (th[i + 1] - th[i - 1]) / 2 / dz;
      const t2 = (th[i + 1] - 2 * th[i] + th[i - 1]) / dz / dz;
      const e = D / eps(th[i]);
      let f = A * t2 + 0.5 * dA * t1 * t1 + E0 * de * e * e * si * c;
      if (twist) {
        const p1 = (ph[i + 1] - ph[i - 1]) / 2 / dz;
        const p2 = (ph[i + 1] - 2 * ph[i] + ph[i - 1]) / dz / dz;
        const q = m.k2 * c * c + m.k3 * si * si;
        const B = c * c * q;
        const dB = -2 * si * c * q + c * c * 2 * (m.k3 - m.k2) * si * c;
        f -= 0.5 * dB * p1 * p1;
        b[i] = (B * p2 + dB * t1 * p1) / Math.max(0.03, c * c);
      }
      a[i] = f;
    }
    for (let i = 1; i < N; i++) {
      th[i] += (dt / m.g) * a[i];
      if (twist) ph[i] += (dt / m.g) * b[i];
    }
  }
  /** 深さ z（0〜1）の分子の向き。x が横、y が縦、z が光の進む向き */
  at(z: number): [number, number, number] {
    const u = Math.min(N - 1e-6, Math.max(0, z * N));
    const i = Math.floor(u);
    const f = u - i;
    const t = this.th[i] + (this.th[i + 1] - this.th[i]) * f;
    const p = this.ph[i] + (this.ph[i + 1] - this.ph[i]) * f;
    return [Math.cos(t) * Math.cos(p), Math.cos(t) * Math.sin(p), Math.sin(t)];
  }
}
