/**
 * 裏で流す計算の種類と中身。Worker（worker.ts）でも、Worker を使えないときのメインスレッドでも、同じ work を回す。
 * 新しい依頼が来たら、同じ名前の前の計算は途中で止める（Runner）
 */
import { Net, type Pair } from './net';
import { batch, type Cond, type Forced, type PairStats, pairStats, type Stats } from './sim';

/** Worker へ渡すグラフ。計算に座標は要らない */
export interface NetData {
  id: string;
  n: number;
  pairs: Pair[];
}
export const pack = (g: Net, id = ''): NetData => ({ id, n: g.n, pairs: g.pairs() });

/** 横軸にする条件 */
export type Axis = 'ttl' | 'pn' | 'k';

export type Job =
  /** グラフごとの成績 */
  | { job: 'stats'; nets: NetData[]; c: Cond; packets: number; forced?: Forced }
  /** 条件の 1 つを xs の値に替えたときの消失率 */
  | { job: 'curve'; nets: NetData[]; c: Cond; packets: number; forced?: Forced; axis: Axis; xs: readonly number[] }
  /** 送信元と宛先の組ごとの成績 */
  | { job: 'pair'; nets: NetData[]; c: Cond; packets: number; forced?: Forced };

export type Reply =
  | { job: 'stats'; id: string; stats: Stats }
  | { job: 'curve'; id: string; x: number; loss: number }
  | { job: 'pair'; n: number; pair: PairStats };

const SEED = 5;
const PAIR_SEED = 9;

/** 依頼を計算し、答えが 1 つ出るたびに返す */
export function* work(m: Job): Generator<Reply> {
  for (const d of m.nets) {
    const g = new Net(d.n, [], d.pairs);
    if (m.job === 'stats') yield { job: 'stats', id: d.id, stats: batch(g, m.c, m.packets, SEED, m.forced) };
    else if (m.job === 'curve')
      for (const x of m.xs) {
        const s = batch(g, { ...m.c, [m.axis]: x }, m.packets, SEED, m.forced);
        yield { job: 'curve', id: d.id, x, loss: s.loss };
      }
    else {
      const pair = pairStats(d.n);
      batch(g, m.c, m.packets, PAIR_SEED, m.forced, pair);
      yield { job: 'pair', n: d.n, pair };
    }
  }
}

/** Worker からの返事。null は終わり */
export type FromWorker = Reply | null;

/** メインスレッドで計算するとき、パケットの数をこの割合に減らす */
const LOCAL_SHARE = 0.05;

export class Runner {
  private readonly stops = new Map<string, () => void>();
  private noWorker = false;

  constructor(private readonly spawn: () => Worker) {}

  /** name の前の計算を止め、m を計算して、答えが出るたびに on を呼ぶ */
  run(name: string, m: Job, on: (r: Reply) => void): void {
    this.stop(name);
    this.stops.set(name, this.noWorker ? this.local(m, on) : this.remote(name, m, on));
  }

  /** name の計算を止め、まだ届いていない答えを捨てる */
  stop(name: string): void {
    this.stops.get(name)?.();
    this.stops.delete(name);
  }

  private remote(name: string, m: Job, on: (r: Reply) => void): () => void {
    let w: Worker;
    try {
      w = this.spawn();
    } catch {
      this.noWorker = true;
      return this.local(m, on);
    }
    const stop = (): void => {
      w.onmessage = w.onerror = null;
      w.terminate();
    };
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      if (e.data) on(e.data);
      else stop();
    };
    w.onerror = (e) => {
      e.preventDefault();
      this.noWorker = true;
      this.run(name, m, on);
    };
    w.postMessage(m);
    return stop;
  }

  private local(m: Job, on: (r: Reply) => void): () => void {
    const it = work({ ...m, packets: m.packets * LOCAL_SHARE });
    let timer = setTimeout(function step() {
      const r = it.next();
      if (r.done) return;
      on(r.value);
      timer = setTimeout(step, 16);
    }, 16);
    return () => clearTimeout(timer);
  }
}
