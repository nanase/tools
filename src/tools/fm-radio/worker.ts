/** 音の SINAD の測定と、停止中の図の計算を、画面を止めないように Worker で行う（lab.ts が頼む） */
import type { LabMsg, LabReply } from './lab';
import { run } from './lab-run';
import type { Pcm } from './measure';

let ref: readonly [Pcm, Pcm] | null = null;

self.onmessage = ({ data }: MessageEvent<LabMsg>) => {
  if ('ref' in data) ref = data.ref;
  else run(data, ref, 0.5, (m: LabReply) => self.postMessage(m));
};
