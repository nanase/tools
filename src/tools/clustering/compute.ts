/** クラスタリングのページの計算の窓口: 今のデータ、データと既定のパラメータの控え、Worker への依頼（結果の控え・順番・取り消し） */

import { type Data, type Params, type Run, range, rng, shuffle } from './core';
import { ctxOf, type DataId, drawnData, makeData } from './data';
import { methodOf } from './methods';
import { draw, MIN_POINTS, S } from './state';
import type { Job, Out } from './worker';

export const dataCache = new Map<string, Data>();
export function getData(id: string, n: number, seed: number, out = 0, lim = 0): Data {
  const k = id === 'draw' ? `draw:${draw.ver}:${lim}` : `${id}:${n}:${seed}:${out}`;
  let d = dataCache.get(k);
  if (!d) {
    if (id === 'draw') {
      const m = draw.x.length,
        ix = lim && m > lim ? shuffle(range(m), rng(draw.ver + 7)).slice(0, lim) : range(m);
      d = drawnData(
        ix.map((i) => draw.x[i]),
        ix.map((i) => draw.y[i]),
        ix.map((i) => draw.t[i]),
      );
    } else d = makeData(id as DataId, n, seed, out / 100);
    if (dataCache.size > 200) dataCache.clear();
    dataCache.set(k, d);
  }
  return d;
}
/** 今選んでいるデータ */
export const curData = (): Data => getData(S.d, S.n, S.seed, S.out);
/** 描いた点が計算できる数あるか */
export const hasDraw = (): boolean => draw.x.length >= MIN_POINTS;
export const P = new Map<string, Params>();
export const paramsOf = (mid: string, d: Data): Params => {
  const k = `${mid}:${d.id}:${d.n}`;
  let p = P.get(k);
  if (!p) {
    p = methodOf(mid).def(ctxOf(d));
    P.set(k, p);
  }
  return p;
};

interface Req {
  key: string;
  job: Omit<Job, 'id'>;
  cbs: ((r: Run) => void)[];
}
const POOL = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
const runCache = new Map<string, Run>();
const queue: Req[] = [];
const pending = new Map<string, Req>();
const idle: Worker[] = [];
const active = new Map<number, Req>();
let jobId = 0;
function dispatch(): void {
  while (queue.length) {
    let w = idle.pop();
    if (!w && active.size < POOL) {
      w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = onResult;
    }
    if (!w) return;
    const r = queue.shift() as Req,
      id = ++jobId;
    active.set(id, r);
    const job: Job = { ...r.job, id };
    w.postMessage(job);
  }
}
function onResult(this: Worker, e: MessageEvent<Out>): void {
  const r = active.get(e.data.id);
  active.delete(e.data.id);
  idle.push(this);
  if (r) {
    if (runCache.size > 600) runCache.delete(runCache.keys().next().value as string);
    runCache.set(r.key, e.data.run);
    pending.delete(r.key);
    for (const cb of r.cbs) cb(e.data.run);
  }
  dispatch();
}
/** 計算を頼む。結果があればすぐ返す。front は順番を先頭にする */
export function request(mid: string, d: Data, p: Params, max: number, front: boolean, cb: (r: Run) => void): void {
  const q: Params = { ...p, seed: S.seed },
    key = JSON.stringify([mid, d.id === 'draw' ? `draw:${draw.ver}` : `${d.id}:${d.n}:${S.out}`, q, max, d.n]),
    got = runCache.get(key);
  if (got) {
    cb(got);
    return;
  }
  const had = pending.get(key);
  if (had) {
    had.cbs.push(cb);
    if (front) {
      const at = queue.indexOf(had);
      if (at > 0) {
        queue.splice(at, 1);
        queue.unshift(had);
      }
    }
    return;
  }
  const r: Req = { key, job: { mid, d, p: q, max }, cbs: [cb] };
  pending.set(key, r);
  if (front) queue.unshift(r);
  else queue.push(r);
  dispatch();
}
/** まだ始まっていない計算を捨てる */
export function dropQueue(): void {
  for (const r of queue) pending.delete(r.key);
  queue.length = 0;
}
