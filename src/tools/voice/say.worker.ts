/** 文の声を先頭から少しずつ作る Worker（say.ts が使う） */
import type { Mora } from './kana';
import { Plan, type Voicing } from './plan';
import { Speaker } from './speaker';

export type Ask = { id: number; list: readonly Mora[]; o: Voicing; fs: number };
export type Part = { id: number; from: number; y: Float32Array<ArrayBuffer>; total: number };
let now = 0;
self.onmessage = (e: MessageEvent<Ask>) => {
  const { id, list, o, fs } = e.data,
    s = new Speaker(new Plan(list, o), fs);
  now = id;
  const go = (): void => {
    if (now !== id) return;
    const from = s.done,
      y = s.run(4800).slice();
    (self as unknown as Worker).postMessage({ id, from, y, total: s.length } satisfies Part, [y.buffer]);
    /* 間に新しい依頼を受け取れるように、1 度手を離す */
    if (s.done < s.length) setTimeout(go);
  };
  go();
};
