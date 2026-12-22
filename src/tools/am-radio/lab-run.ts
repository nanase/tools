/** 頼まれた測定と停止中の図を計算し、できた順に返す。Worker と、Worker を使えないときの主スレッドで使う */
import type { LabJob, LabReply } from './lab';
import { measure, still } from './measure';

export function run(job: LabJob, reply: (m: LabReply) => void): void {
  if (job.still) reply({ n: job.n, still: still(job.still) });
  if (job.measure) reply({ n: job.n, sinad: measure(job.measure.p, { t0: job.measure.t0 }).sinad });
  reply({ done: true });
}
