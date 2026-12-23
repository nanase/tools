/** 場面の立体を作る Worker。場面の名前を受け取り、GPU へ送る形に詰めた立体を返す */
import { build } from './bake/build';
import type { Subject } from './motion';

self.onmessage = (e: MessageEvent<Subject>) => {
  const parts = build(e.data);
  self.postMessage(parts, { transfer: Object.values(parts).map((p) => p.data) });
};
