/** 場面の立体を Worker に作らせる。Worker を使えないときは、ページの側で同じ計算をする */
import type { Parts } from './bake/build';
import type { Subject } from './motion';

export interface PartsJob<S extends Subject> {
  done: Promise<Parts<S>>;
  /** やめる。done は終わらないままになる */
  stop: () => void;
}
export function makeParts<S extends Subject>(s: S): PartsJob<S> {
  let stop = (): void => undefined;
  const done = new Promise<Parts<S>>((ok, ng) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    stop = () => w.terminate();
    w.onmessage = (e: MessageEvent<Parts<S>>) => {
      stop();
      ok(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault();
      stop();
      ng(new Error(e.message));
    };
    w.postMessage(s);
  }).catch(async () => (await import('./bake/build')).build(s));
  return { done, stop: () => stop() };
}
