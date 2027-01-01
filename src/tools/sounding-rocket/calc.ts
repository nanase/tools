/** 飛行の計算の頼み方。Worker で計算し、続けて条件が変わったときは最後の条件だけを計算する */
import { type LatestWorker, latestWorker } from '@lib/ui/latest-worker';
import { type FlightData, fly, type Setup } from './flight';
import type { Relief } from './land';
import { type Flight, readable } from './track';

export class Calc {
  /** 計算を頼んでから、その結果を渡すまでの間 */
  busy = false;
  private set: Setup;
  private readonly w: LatestWorker;

  /**
   * @param land 標高。画像を読めなかったときは null で、平らな地面として計算する
   * @param done 最後に頼んだ条件の計算が終わったときに呼ぶ
   */
  constructor(
    set: Setup,
    private readonly land: { heights: Float32Array[]; relief: Relief } | null,
    private readonly done: (f: Flight) => void,
  ) {
    this.set = set;
    this.w = latestWorker<FlightData>({
      spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
      onSpawn: () => {
        if (land) this.w.send({ heights: land.heights });
      },
      onReply: (d) => this.settle(d),
      onFail: () => this.run(this.set),
      onError: () => {
        this.busy = false;
      },
    });
  }

  run(set: Setup): void {
    this.set = set;
    this.busy = true;
    const { land } = this;
    this.w.request(
      () => this.set,
      (s) => this.settle(fly(s, land ? (x, z) => land.relief.at(x, z) : undefined)),
    );
  }

  private settle(d: FlightData): void {
    if (this.w.settle()) {
      this.run(this.set);
      return;
    }
    this.busy = false;
    this.done(readable(d));
  }
}
