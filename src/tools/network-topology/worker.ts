/** 裏で流す計算の Worker。依頼を 1 つ受けて答えを順に返し、終わりに null を送る */
import { type FromWorker, type Job, work } from './jobs';

self.onmessage = (e: MessageEvent<Job>) => {
  for (const r of work(e.data)) self.postMessage(r satisfies FromWorker);
  self.postMessage(null satisfies FromWorker);
};
