/** 音の SINAD の測定と、停止中の図の計算を、画面を止めないように Worker で行う（lab.ts が頼む） */
import type { LabJob, LabReply } from './lab';
import { run } from './lab-run';

self.onmessage = ({ data }: MessageEvent<LabJob>) => {
  run(data, (m: LabReply) => self.postMessage(m));
};
