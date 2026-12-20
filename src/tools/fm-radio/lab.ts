/** 測定と停止中の図を Worker に頼む。計算中に条件が変わったら、終わったあとに最新の条件で 1 回だけ計算し直す */
import { latestWorker } from '@lib/ui/latest-worker';
import { run } from './lab-run';
import type { LinkParams } from './link';
import type { HearJob, Pcm, Quality, Still } from './measure';

/** 1 回の計算。いらないほうは null */
export interface LabJob {
  hear: HearJob | null;
  still: { p: LinkParams; a: Pcm; b: Pcm | null } | null;
}
/** ref は混信を測るための 2 局の番組。1 度だけ送る */
export type LabMsg = LabJob | { ref: readonly [Pcm, Pcm] };
export type LabReply = { quality: Quality } | { still: Still } | { done: true };

/** 主スレッドで測るときは、画面が止まる時間を短くする [s] */
const LOCAL_SEC = 0.2;

export interface LabOptions {
  /** 頼む直前の条件から計算の中身を作る */
  job: () => LabJob;
  onQuality: (q: Quality) => void;
  onStill: (s: Still) => void;
}

export class Lab {
  private ref: readonly [Pcm, Pcm] | null = null;
  private readonly worker = latestWorker<LabReply>({
    spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    onSpawn: () => this.sendRef(),
    onReply: (m) => this.take(m),
    onFail: () => this.ask(),
  });

  constructor(private readonly o: LabOptions) {}

  /** 混信を測れるか */
  get ready(): boolean {
    return this.ref !== null;
  }

  setRef(ref: readonly [Pcm, Pcm]): void {
    this.ref = ref;
    this.sendRef();
  }

  private sendRef(): void {
    if (this.ref) this.worker.send({ ref: this.ref } satisfies LabMsg);
  }

  ask(): void {
    this.worker.request(this.o.job, (job) => run(job, this.ref, LOCAL_SEC, (m) => this.take(m)));
  }

  private take(m: LabReply): void {
    if ('quality' in m) this.o.onQuality(m.quality);
    else if ('still' in m) this.o.onStill(m.still);
    else if (this.worker.settle()) this.ask();
  }
}
