/**
 * 聴き比べのページの計算の頼み方: 動いている間に頼まれたら、終わってから最新の条件で 1 度だけ頼み直す。
 * 条件が続けて変わる間は 20 ms ためてから頼み、その間に届いた前の条件の結果は捨てる。
 * Worker の計算が例外で止まったら、表示を空にして知らせる（通知を使うので、ページは ToolLayout の toast を付ける）。
 * Worker のスクリプトを読み込めなかったときは、以後は依頼せずに、空にして知らせる（応答が来ないので、依頼すると計算中の表示が残る）。
 * Worker の中は lib/audio/listen-job.ts の SourceCache が担当する。
 * 計算中の表示（#ls-busy）を使うので、1 ページに 1 本だけ置く
 */
import { $ } from '@lib/ui/dom';
import { toast } from '@lib/ui/toast';
import { CALC_FAIL, CALC_GONE, workerGone } from './calc-fail';

export interface CalcLoopOpts<Job, Out extends { id: number }> {
  worker: Worker;
  /**
   * 音源の入り口（lib/audio-input/listen-source.ts の ListenSource）。
   * has は、計算に使う音源があるか返す。send は has と同じ値を返し、音源があれば前と違うときだけ Worker へ音源を送る。
   * forget の後の send は、同じ音源でも送り直す
   */
  source: { has(): boolean; send(worker: Worker): boolean; forget(): void };
  /** 条件の計算の依頼。id は依頼ごとに進む番号 */
  job: (id: number) => Job;
  /** 音源がまだないとき（ファイルやマイクを選ぶ前）と、計算が落ちたとき・Worker を読み込めないとき: 結果を捨てて、表示を空にする */
  empty: () => void;
  /** 計算の結果が届いた（後から条件が変わっていれば、頼み直すだけでここへは来ない） */
  done: (out: Out) => void;
}

export class CalcLoop<Job, Out extends { id: number }> {
  private jobN = 0;
  private busy = false;
  private again = false;
  private timer = 0;
  /** Worker を読み込めなかった。もう計算を頼めない */
  private gone = false;
  private readonly spin = $('#ls-busy');

  constructor(private readonly o: CalcLoopOpts<Job, Out>) {
    o.worker.onmessage = (e: MessageEvent<Out>) => {
      /* 失敗した依頼の応答は、依頼し直した後に届くことがある */
      if (e.data.id !== this.jobN || !this.accept()) return;
      this.spin.hidden = true;
      o.done(e.data);
    };
    /* 計算の例外では Worker は生きているので、そのまま使う */
    o.worker.onerror = (e) => {
      e.preventDefault();
      /* 音源を作る途中で落ちたかもしれないので、次の依頼で送り直す */
      o.source.forget();
      if (workerGone(e)) this.gone = true;
      if (!this.accept()) return;
      this.spin.hidden = true;
      o.empty();
      toast(this.gone ? CALC_GONE : CALC_FAIL);
    };
  }

  /** 計算を頼む（20 ms ためる） */
  run(): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      if (!this.busy) {
        this.post();
        return;
      }
      this.again = true;
      /* 音の無い入力へ切り替えたら、応答を待たずに前の音を止める（前の応答は again で捨てる）。音のある入力へ戻ったときは、待つ間も計算中を出す */
      if (this.o.source.has()) this.spin.hidden = false;
      else this.post();
    }, 20);
  }

  /** 依頼した計算の応答か失敗が届いた。今の条件のものなら true */
  private accept(): boolean {
    if (!this.busy) return false;
    this.busy = false;
    if (this.again) {
      this.again = false;
      this.post();
      return false;
    }
    /* 変わった条件をためている間は、タイマが頼むのを待つ */
    return !this.timer;
  }

  private post(): void {
    /* 今の条件で頼むので、ためている分は要らない */
    clearTimeout(this.timer);
    this.timer = 0;
    if (this.gone) {
      this.spin.hidden = true;
      this.o.empty();
      toast(CALC_GONE);
      return;
    }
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
