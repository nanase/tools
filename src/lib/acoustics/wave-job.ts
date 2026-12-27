/**
 * 音の波形のパネル（lib/acoustics/wave-view.ts の WaveView）に出す音を、Web Worker で作って渡す。
 * パネルが閉じている間（見出しで閉じる動きの間を含む）は計算せず、開いたときに最新の状態で計算する。
 * 依頼した後に次の依頼が来たら、古い応答は捨てる。
 * Worker が失敗したら（作れない・作った後のエラー）メインスレッドで計算し、それもできなければパネルに知らせる。
 * ただし前の依頼の応答も待っていたときの失敗では、先に最新の依頼を作り直した Worker へ送り直す。
 * 知らせた後は、次の依頼か開き直しで Worker を作り直す。
 * Worker 側は serveRender で受ける（ピアノ・オルガン・ギターの worker.ts）。
 * 組む .astro は components/WavePanel.astro（パネルが開いているかは WaveView の box で見る）。
 * lib/ui/latest-worker.ts との違い: あちらは計算中の依頼を最新の 1 つだけ待たせ、Worker の失敗の後はメインスレッドで計算し続ける。
 * こちらはパネルが開いている間の再計算で、依頼を 60 ms ためてから送り、依頼ごとの番号で古い応答を捨てる。
 * 計算中に次を頼んでも待たせず、Worker の失敗の後も次の依頼で作り直す
 */

import type { WaveView } from './wave-view';

/** Worker への依頼の共通部分 */
export interface WaveJob {
  id: number;
  /** サンプリング周波数 [Hz] */
  fs: number;
}

/** Worker からの応答: 依頼の id と、作った音（1 m 先の音圧） */
export interface WaveReply {
  id: number;
  y: Float32Array;
}

export interface WaveJobsOpts<J extends WaveJob> {
  view: WaveView;
  /**
   * Worker を作る。`new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })` は
   * ビルドが探せるように、ページのファイルへ書く。作れなければ例外を投げてよい（作り直しは次の依頼で試す）
   */
  spawn: () => Worker;
  /** 依頼を作る（id は、この依頼に付ける番号）。今は依頼しないなら null（パネルを開き直したときも、もう一度呼ぶ） */
  job: (id: number) => J | null;
  /** Worker を使えないときの計算（メインスレッドで同じ計算をする）。省くと、Worker を使えないときはパネルに知らせる */
  local?: (j: J) => Float32Array;
  /** スペクトルを取る範囲。省くと初めの FFT の長さぶん */
  seg?: (y: Float32Array, fs: number) => Float32Array;
}

export class WaveJobs<J extends WaveJob> {
  private id = 0;
  private worker: Worker | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** 今の状態の依頼を、まだ作っていない（開いたときに作る） */
  private dirty = true;
  /** Worker へ送って、応答を待っている依頼（送った順。Worker はこの順に計算する） */
  private waiting: J[] = [];

  constructor(private readonly o: WaveJobsOpts<J>) {
    const box = o.view.box;
    box.addEventListener('toggle', () => {
      if (box.open && this.dirty) this.render();
    });
  }

  /** 音を計算し直す（状態が変わったときに呼ぶ。少し待ってから頼む） */
  render(): void {
    clearTimeout(this.timer);
    this.dirty = true;
    if (!this.shown()) return;
    this.timer = setTimeout(() => {
      /* 待つ間に閉じたら頼まない */
      if (!this.shown()) return;
      const j = this.o.job(this.id + 1);
      if (!j) return;
      this.dirty = false;
      this.id = j.id;
      this.o.view.fs = j.fs;
      this.send(j);
    }, 60);
  }

  /** 依頼を Worker へ送る。Worker を作れなければ、メインスレッドで計算する */
  private send(j: J): void {
    this.worker ??= this.make();
    if (this.worker) {
      this.waiting.push(j);
      this.worker.postMessage(j);
    } else this.compute(j);
  }

  /** パネルが開いていて、閉じる動きの途中でもない（data-closing は lib/page/tool-page.ts が付ける） */
  private shown(): boolean {
    const box = this.o.view.box;
    return box.open && box.dataset.closing === undefined;
  }

  private make(): Worker | null {
    try {
      const w = this.o.spawn();
      w.onmessage = (e: MessageEvent<WaveReply>) => {
        /* 捨てた Worker の応答で、作り直した Worker の応答待ちを減らさない */
        if (this.worker !== w) return;
        this.waiting.shift();
        if (e.data.id !== this.id) return;
        /* 次の状態の依頼を作る前に届いた応答は、前の状態のもの */
        if (!this.dirty) this.done(e.data.y);
      };
      w.onerror = (e) => {
        e.preventDefault();
        this.drop(w);
      };
      return w;
    } catch {
      return null;
    }
  }

  /**
   * 作った後に失敗した Worker を捨てる（次の依頼で作り直す）。今の状態の応答を待っていたら、代わりに計算する。
   * 前の依頼の応答も待っていたら、失敗したのはそちらかもしれないので、最新の依頼を作り直した Worker へ送り直す
   */
  private drop(w: Worker): void {
    if (this.worker !== w) return;
    w.terminate();
    this.worker = null;
    const first = this.waiting[0],
      last = this.waiting.at(-1);
    this.waiting = [];
    if (!last || this.dirty) return;
    /* 閉じている間は計算せず、開き直したときに頼み直す */
    if (!this.shown()) this.dirty = true;
    else if (first === last) this.compute(last);
    else this.send(last);
  }

  /** メインスレッドで計算して描く。計算できなければ知らせて、開き直したときに頼み直す */
  private compute(j: J): void {
    if (!this.o.local) {
      this.fail();
      return;
    }
    let y: Float32Array;
    try {
      y = this.o.local(j);
    } catch (err) {
      this.fail();
      throw err;
    }
    this.done(y);
  }

  private fail(): void {
    this.dirty = true;
    this.o.view.fail();
  }

  private done(y: Float32Array): void {
    const v = this.o.view;
    v.set(y, v.fs, this.o.seg?.(y, v.fs));
  }
}

/** Worker の中でだけ、依頼を render で計算して返す（メインスレッドで読み込まれたときは何もしない） */
export function serveRender<J extends WaveJob>(render: (j: J) => Float32Array): void {
  if (typeof document !== 'undefined') return;
  self.onmessage = (e: MessageEvent<J>) => {
    const y = render(e.data);
    postMessage({ id: e.data.id, y } satisfies WaveReply, { transfer: [y.buffer] });
  };
}
