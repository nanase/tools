/** 頼まれた測定と停止中の図を計算し、できた順に返す。Worker と、Worker を使えないときの主スレッドで使う */
import type { LabJob, LabReply } from './lab';
import { hear, type Pcm, still } from './measure';

/** sec は試験音で測る長さ [s] */
export function run(job: LabJob, ref: readonly [Pcm, Pcm] | null, sec: number, reply: (m: LabReply) => void): void {
  if (job.hear) reply({ quality: hear(job.hear, ref, sec) });
  if (job.still) reply({ still: still(job.still.p, job.still.a, job.still.b) });
  reply({ done: true });
}
