/** 整調の欄の色のために、整調の組を 1 つずつ調べる Worker（1 組に 0.5 s ほどかかる） */
import { judge, type Verdict } from './judge';
import type { Reg } from './model';

export interface JudgeIn {
  key: string;
  reg: Reg;
}
export interface JudgeOut {
  key: string;
  v: Verdict;
}

self.onmessage = (e: MessageEvent<JudgeIn>) => {
  const out: JudgeOut = { key: e.data.key, v: judge(e.data.reg) };
  (self as unknown as Worker).postMessage(out);
};
