/** 枝の成長を計算する Worker。受け持つ枝の番号を先に受け取り、そのあとは依頼のたびに全部の枝を進める */
import { type FromWorker, Limb, type ToWorker } from './limb';

let limbs: Limb[] = [];

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if ('arms' in m) {
    limbs = m.arms.map((a) => new Limb(a));
    self.postMessage({ ready: true } satisfies FromWorker);
    return;
  }
  const parts = limbs.map((l) => l.run(m.ask));
  self.postMessage({ id: m.ask.id, parts } satisfies FromWorker, {
    transfer: parts.flatMap((p) => (p.pixels ? [p.pixels.buffer as ArrayBuffer] : [])),
  });
};
