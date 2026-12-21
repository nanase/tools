/**
 * 経路の搬送波の位相。遅れと周波数から決まるが、再生中に人や塔を動かすと位相が速く回りすぎて音が追えないので、
 * そこへ向かう速さを毎秒 6 回りに抑える。飛行機の経路は、動いている間ずっと回る
 */
import { TAU } from './dsp';
import { CARRIER_MHZ, type PhaseSource, type Ray } from './reception';

/** 位相が追いかける速さの上限 [回/秒] */
const MAX_TURNS = 6;

export class Phases implements PhaseSource {
  private readonly now = new Map<string, number>();
  private slew = 0;
  private planePh: number | null = null;
  /** 直前の計算で、行き先に届いていない経路があった。次のコマでも計算を続ける */
  turning = false;

  /** 次の read の前に呼ぶ。dt は前の計算からの秒数。0 なら速さを抑えず、行き先の位相にする */
  begin(dt: number): void {
    this.slew = dt;
    this.turning = false;
    if (!dt) this.now.clear();
  }

  get plane(): number {
    return this.planePh ?? 0;
  }

  /** 飛行機の位相を、行き先から決め直す */
  resetPlane(): void {
    this.planePh = null;
  }

  /** 飛行機の位相を進める。rate は回る速さ [回/秒] */
  turnPlane(rate: number, dt: number): void {
    this.planePh = (this.plane + TAU * rate * dt) % TAU;
  }

  of(ray: Ray): number {
    /* 反射では位相が反転する */
    const to = -TAU * ((CARRIER_MHZ * ray.us) % 1) - (ray.kind === 'direct' ? 0 : Math.PI);
    if (ray.kind === 'plane') {
      this.planePh ??= to;
      return this.planePh;
    }
    if (!this.slew) return to;
    const key = `${ray.kind}${Number.isNaN(ray.x) ? '' : ray.x.toFixed(3)}`,
      v = this.now.get(key) ?? to,
      d = to - v - TAU * Math.round((to - v) / TAU),
      max = TAU * MAX_TURNS * this.slew,
      next = Math.abs(d) > max ? v + Math.sign(d) * max : to;
    if (next !== to) this.turning = true;
    this.now.set(key, next);
    return next;
  }
}
