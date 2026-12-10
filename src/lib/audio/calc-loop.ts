/**
 * 聴き比べのページの計算の頼み方: 動いている間に頼まれたら、終わってから最新の条件で 1 度だけ頼み直す。
 * 条件が続けて変わる間は 20 ms ためてから頼む。Worker の中は lib/audio/listen-job.ts の SourceCache が受け持つ。
 * 計算中の表示（#ls-busy）を使うので、1 ページに 1 本だけ置く
 */
import { $ } from '@lib/ui/dom';

export interface CalcLoopOpts<Job, Out> {
  worker: Worker;
  /**
   * 音源の入り口（lib/audio-input/listen-source.ts の ListenSource）。
   * send は、計算に使う音源があるか返し、あれば前と違うときだけ Worker へ音源を送る
   */
  source: { send(worker: Worker): boolean };
  /** 条件の計算の依頼。id は依頼ごとに進む番号 */
  job: (id: number) => Job;
  /** 音源がまだないとき（ファイルやマイクを選ぶ前）: 結果を捨てて、表示を空にする */
  empty: () => void;
  /** 計算の結果が届いた（待たせた依頼があれば、頼み直すだけでここへは来ない） */
  done: (out: Out) => void;
}

export class CalcLoop<Job, Out> {
  private jobN = 0;
  private busy = false;
  private again = false;
  private timer = 0;
  private readonly spin = $('#ls-busy');

  constructor(private readonly o: CalcLoopOpts<Job, Out>) {
    o.worker.onmessage = (e: MessageEvent<Out>) => {
      this.busy = false;
      if (this.again) {
        this.again = false;
        this.post();
        return;
      }
      this.spin.hidden = true;
      o.done(e.data);
    };
  }

  /** 計算を頼む（20 ms ためる） */
  run(): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (this.busy) this.again = true;
      else this.post();
    }, 20);
  }

  private post(): void {
    if (!this.o.source.send(this.o.worker)) {
      this.spin.hidden = true;
      this.o.empty();
      return;
    }
    this.busy = true;
    this.spin.hidden = false;
    this.o.worker.postMessage(this.o.job(++this.jobN));
  }
}
