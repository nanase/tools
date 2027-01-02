/** 2 つの図で共通の、電球の種類・電圧・封入ガスと、フィラメントの温度 */
import { Filament } from './filament';
import { type Kind, LAMPS } from './lamp';

/** 温度がこれより遅く変わるようになったら、落ち着いたとみなす [K/s] */
const REST = 0.02;
/** 1 コマを分けて計算する数 */
const PARTS = 6;

export class State {
  kind: Kind = 'home';
  gas = true;
  volt = LAMPS.home.volts;
  F = new Filament(LAMPS.home, true).settle(LAMPS.home.volts);
  /** 温度が落ち着いているか */
  private rest = true;

  /** 製品と同じ封入ガスか */
  get usual(): boolean {
    return this.gas === LAMPS[this.kind].filled;
  }
  /** 種類を替える。電圧と封入ガスは、その電球の標準に戻す */
  pick(k: Kind): void {
    const s = LAMPS[k];
    this.kind = k;
    this.gas = s.filled;
    this.volt = s.volts;
    this.F = new Filament(s, s.filled).settle(s.volts);
    this.rest = true;
  }
  set(v: number): void {
    this.volt = v;
    this.rest = false;
  }
  /** 封入ガスを替える。温度は今の値から変わっていく */
  fill(on: boolean): void {
    const F = new Filament(LAMPS[this.kind], on);
    F.T.set(this.F.T);
    F.i = this.volt / F.r;
    this.F = F;
    this.gas = on;
    this.rest = false;
  }
  /** dt 秒だけ進める。still なら途中を省いて落ち着かせる。まだ変わっている間は true */
  step(dt: number, still: boolean): boolean {
    if (this.rest) return false;
    if (still) {
      this.F.settle(this.volt);
      this.rest = true;
      return false;
    }
    if (dt <= 0) return true;
    const was = this.F.peak;
    for (let i = 0; i < PARTS; i++) this.F.step(this.volt, Math.max(1e-4, dt / PARTS));
    this.rest = Math.abs(this.F.peak - was) < REST * dt;
    return !this.rest;
  }
}
