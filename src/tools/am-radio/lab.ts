/** 音の SINAD の測定と停止中の図を Worker に頼む。計算中に条件が変わったら、終わったあとに最新の条件で 1 回だけ計算し直す */
import { latestWorker } from '@lib/ui/latest-worker';
import { run } from './lab-run';
import type { LinkInput, Snap } from './link';
import type { StillInput } from './measure';

/** 1 回の計算。いらないほうは null。t0 は揺らぎの時刻 [s]。n は頼んだときの条件の番号で、返事にそのまま付ける */
export interface LabJob {
  n: number;
  measure: { p: LinkInput; t0: number } | null;
  still: StillInput | null;
}
/** sinad が null なら測れなかった（同期検波がまだ同期していないなど） */
export type LabReply = { n: number; sinad: number | null } | { n: number; still: Snap } | { done: true };

export interface LabOptions {
  /** 頼む直前の条件から計算の中身を作る */
  job: () => LabJob;
  onSinad: (v: number | null, n: number) => void;
  onStill: (s: Snap, n: number) => void;
  /** Worker が落ちて主スレッドに切り替えた。落ちた計算で頼んでいた分を、次の依頼に入れ直す */
  onLost: () => void;
}

export class Lab {
  private readonly worker = latestWorker<LabReply>({
    spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    onReply: (m) => this.take(m),
    onFail: () => {
      this.o.onLost();
      this.ask();
    },
  });

  constructor(private readonly o: LabOptions) {}

  ask(): void {
    this.worker.request(this.o.job, (job) => run(job, (m) => this.take(m)));
  }

  private take(m: LabReply): void {
    if ('sinad' in m) this.o.onSinad(m.sinad, m.n);
    else if ('still' in m) this.o.onStill(m.still, m.n);
    else if (this.worker.settle()) this.ask();
  }
}
