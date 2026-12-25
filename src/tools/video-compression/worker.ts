/** 符号化のワーカー。仕事を受け取り、1 コマずつ返す。終わったら null を返す */
import { type Job, runJob } from './job';

self.onmessage = (e: MessageEvent<Job>) => {
  for (const d of runJob(e.data)) self.postMessage(d);
  self.postMessage(null);
};
