/**
 * 映像を 3 つの記録方法で符号化する。処理をワーカーに割り当て、計算できたコマから渡す。
 * ワーカーを使えないときは、メインスレッドで 1 コマずつ計算する
 */
import { type Coded, METHODS, type Method, type Pic } from './codec';
import { type Done, type Job, jobsOf, runJob } from './job';

/** 1 つの記録方法の結果。まだ計算していないコマは undefined */
export interface Track {
  coded: (Coded | undefined)[];
  rec: (Pic | undefined)[];
  /** 計算できたコマの数 */
  got: number;
}
export type Tracks = Record<Method, Track>;

const POOL = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
const blank = (n: number): Track => ({ coded: new Array(n), rec: new Array(n), got: 0 });

export class Engine {
  tracks: Tracks = { intra: blank(0), diff: blank(0), mc: blank(0) };
  private queue: Job[] = [];
  /** 手の空いているワーカーと、計算しているワーカー */
  private idle: Worker[] = [];
  private busy = new Map<Worker, Job>();
  private local = false;
  /** run() のたびに進める。古い計算を見分ける */
  private turn = 0;
  /** メインスレッドで計算している turn */
  private working = -1;

  /** @param onFrame 1 コマ計算できるたびに呼ぶ */
  constructor(private readonly onFrame: () => void) {}

  /** 前の計算をやめて、src を計算し直す。first の記録方法から先に計算する */
  run(src: readonly Pic[], step: number, gop: number, first: Method): void {
    this.turn++;
    for (const w of this.busy.keys()) w.terminate();
    this.busy.clear();
    this.tracks = { intra: blank(src.length), diff: blank(src.length), mc: blank(src.length) };
    this.queue = [first, ...METHODS.filter((m) => m !== first).reverse()].flatMap((m) => jobsOf(src, m, step, gop));
    this.deal();
  }

  private take(d: Done): void {
    const t = this.tracks[d.method];
    if (!t.coded[d.n]) t.got++;
    t.coded[d.n] = d.coded;
    t.rec[d.n] = d.rec;
    this.onFrame();
  }

  private deal(): void {
    while (!this.local && this.queue.length && (this.idle.length || this.busy.size < POOL)) {
      const w = this.idle.pop() ?? this.spawn();
      if (!w) break;
      const j = this.queue.shift() as Job;
      this.busy.set(w, j);
      w.postMessage(j);
    }
    if (this.local) void this.work();
  }

  private spawn(): Worker | null {
    try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<Done | null>) => {
        if (!this.busy.has(w)) return;
        if (e.data) {
          this.take(e.data);
          return;
        }
        this.busy.delete(w);
        if (this.local) w.terminate();
        else this.idle.push(w);
        this.deal();
      };
      w.onerror = (e) => {
        e.preventDefault();
        const j = this.busy.get(w);
        this.busy.delete(w);
        w.terminate();
        if (j) this.queue.unshift(j);
        this.local = true;
        this.deal();
      };
      return w;
    } catch {
      this.local = true;
      return null;
    }
  }

  /** メインスレッドで残りの仕事を進める。1 コマごとに画面へ手を戻す */
  private async work(): Promise<void> {
    const { turn } = this;
    if (this.working === turn) return;
    this.working = turn;
    while (this.queue.length) {
      const j = this.queue.shift() as Job;
      for (const d of runJob(j)) {
        this.take(d);
        await new Promise((ok) => setTimeout(ok));
        if (turn !== this.turn) return;
      }
    }
    this.working = -1;
  }
}
