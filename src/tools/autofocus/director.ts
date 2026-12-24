/** 測った所で止めて見せながら、ピント合わせをゆっくり進める */
import type { PhaseAF } from './af';

/** 実時間に対する速さと、測った像を見せる秒数 */
export const PACE = { slow: { rate: 0.12, show: 1.5 }, fast: { rate: 0.5, show: 0.4 } } as const;
export type Pace = keyof typeof PACE;
/** 計算の刻み [s] */
const DT = 0.001;

export class Director {
  pace: Pace = 'slow';
  private left = 0;
  private span = 1;
  constructor(private readonly unit: PhaseAF) {}
  /** 測った像を見せている間の進み（0〜1）。見せていなければ null */
  get hold(): number | null {
    return this.left > 0 ? 1 - this.left / this.span : null;
  }
  get active(): boolean {
    return this.left > 0 || this.unit.busy || !this.unit.drive.idle;
  }
  start(): void {
    this.left = 0;
    this.unit.start();
  }
  stop(): void {
    this.left = 0;
    this.unit.stop();
  }
  tick(dt: number): void {
    if (this.left > 0) {
      this.left = Math.max(0, this.left - dt);
      return;
    }
    if (!this.active) return;
    const { rate, show } = PACE[this.pace],
      reads = this.unit.reads,
      n = Math.max(1, Math.ceil((dt * rate) / DT));
    for (let i = 0; i < n; i++) {
      this.unit.step((dt * rate) / n);
      if (this.unit.reads === reads) continue;
      /* 端まで動かして探す間は何十回も測るので、ほとんど止めない */
      this.span =
        this.unit.phase === 'scan' || this.unit.phase === 'fail' ? 0.02 : show * (this.unit.reads === 1 ? 1 : 0.6);
      this.left = this.span;
      return;
    }
  }
  /** 終わりまで進める（動きを減らす設定） */
  finish(each: () => void): void {
    this.left = 0;
    while (this.active) {
      this.unit.step(DT);
      each();
    }
  }
}
