/**
 * 音の波形の枠（lib/acoustics/wave-view.ts の WaveView）に出す音を、Web Worker で作って渡す。
 * 枠が閉じている間は計算せず、開いたときに最新の状態で計算する。頼んだ後に次の頼みが来たら、古い返事は捨てる。
 * Worker 側は serveRender で受ける（ピアノ・オルガン・ギターの worker.ts）。
 * 組む .astro は components/WavePanel.astro（枠が開いているかは WaveView の box で見る）。
 * lib/ui/latest-worker.ts との違い: あちらは計算中の依頼を最新の 1 つだけ待たせ、Worker の失敗でメインスレッドへ切り替える。
 * こちらは枠が開いている間の再計算で、依頼を 60 ms ためてから頼み、依頼ごとの番号で古い返事を捨てる。
 * 計算中に次を頼んでも待たせず、Worker の失敗は扱わない（失敗すると、依頼のたびに Worker を作り直す）
 */

import type { WaveView } from './wave-view';

/** Worker への依頼の共通部分 */
export interface WaveJob {
  id: number;
  /** サンプリング周波数 [Hz] */
  fs: number;
}

/** Worker からの返事: 依頼の id と、作った音（1 m 先の音圧） */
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
  /** 依頼を作る（id は、この依頼に付ける番号）。今は頼まないなら null（枠を開き直したときも、もう一度呼ぶ） */
  job: (id: number) => J | null;
  /** Worker を使えないときの計算（メインスレッドで同じ計算をする）。省くと、Worker を使えないときは何も描かない */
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
    if (!this.o.view.box.open) return;
    this.timer = setTimeout(() => {
      /* 待つ間に閉じたら頼まない */
      if (!this.o.view.box.open) return;
      const j = this.o.job(this.id + 1);
      if (!j) return;
      this.dirty = false;
      this.id = j.id;
      this.o.view.fs = j.fs;
      this.worker ??= this.make();
      if (this.worker) this.worker.postMessage(j);
      else if (this.o.local) this.done(this.o.local(j));
    }, 60);
  }

  private make(): Worker | null {
    try {
      const w = this.o.spawn();
      w.onmessage = (e: MessageEvent<WaveReply>) => {
        if (e.data.id === this.id) this.done(e.data.y);
      };
      return w;
    } catch {
      return null;
    }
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
