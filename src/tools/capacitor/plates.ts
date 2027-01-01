/** 抵抗を通して電源につないだ、向かい合う 2 枚の極板の計算 */

/** スイッチのつなぐ先: 電源・どこにもつながない・放電 */
export type Pos = 'ch' | 'off' | 'dis';
/** 面積と間隔が同じ割合のときの静電容量 [F]。充電の様子が目で追える速さになるように決めた */
const C0 = 5000e-6,
  /** 計算の刻みの上限 [s] */
  STEP = 0.004,
  /** 極板が動く速さ [1/s] */
  RATE = 0.6;

export class Plates {
  pos: Pos = 'ch';
  /** 交流の電源か */
  ac = false;
  /** 電源の電圧（交流では振幅）[V]・交流の周波数 [Hz]・抵抗 [Ω] */
  e = 10;
  f = 0.5;
  r = 330;
  /** 極板の面積と間隔。いちばん大きいときを 1 とする */
  area = 0.75;
  gap = 0.75;
  /** 面積と間隔の目標 */
  readonly aim = { area: 0.75, gap: 0.75 };
  t = 0;
  /** たまった電荷 [C]・電流 [A] */
  q = 0;
  i = 0;
  /** 始めから通った電荷 [C] */
  moved = 0;
  /** 交流の位相（1 周期で 1 増える） */
  private phase = 0;

  /** 静電容量 [F]。面積に比例し、間隔に反比例する */
  get c(): number {
    return (C0 * this.area) / this.gap;
  }
  /** コンデンサの電圧 [V] */
  get v(): number {
    return this.q / this.c;
  }
  /** 時定数 [s] */
  get tau(): number {
    return this.r * this.c;
  }
  /** 電源の電圧 [V] */
  get supply(): number {
    return this.ac ? this.e * Math.sin(this.phase * 2 * Math.PI) : this.e;
  }
  /** 極板が動いているか */
  get moving(): boolean {
    return this.area !== this.aim.area || this.gap !== this.aim.gap;
  }
  /** 極板をすぐに目標の形にする */
  settle(): void {
    Object.assign(this, this.aim);
    this.flow();
  }
  /** 電荷をなくす */
  empty(): void {
    this.q = this.phase = 0;
    this.flow();
  }
  /** 今の電流を求める */
  flow(): void {
    this.i = this.pos === 'off' ? 0 : ((this.pos === 'ch' ? this.supply : 0) - this.v) / this.r;
  }
  /**
   * dt [s] 進める。刻みの間は電源の電圧が変わらないものとして、q' = (e − q / C) / R の厳密解で進める。
   * 極板が動いても電荷はそのままなので、つながっていれば電流が流れ、切り離していれば電圧だけが変わる
   */
  step(dt: number): void {
    const near = (a: number, to: number): number => a + Math.sign(to - a) * Math.min(Math.abs(to - a), dt * RATE);
    this.area = near(this.area, this.aim.area);
    this.gap = near(this.gap, this.aim.gap);
    const n = Math.max(1, Math.ceil(dt / STEP)),
      h = dt / n,
      { c } = this,
      keep = Math.exp(-h / this.tau);
    for (let k = 0; k < n; k++) {
      this.phase += h * this.f;
      if (this.pos === 'off') continue;
      const q = c * (this.pos === 'ch' ? this.supply : 0),
        was = this.q;
      this.q = q + (was - q) * keep;
      this.moved += this.q - was;
    }
    this.flow();
    this.t += dt;
  }
}
