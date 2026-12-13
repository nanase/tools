/**
 * 調律の Worker を起こし、返事と失敗を渡す（client.ts の retune から使う）。
 * 返事はストップごとに何度も届くので、返事を 1 つで終える lib/ui/worker-ask.ts の askWorker とは別にしてある。
 * Worker のファイル自体を読み込めなかったとき（通信の失敗など）と、調律の途中で例外が出たときは onerror が届くので、
 * どちらも失敗として知らせて Worker を止める。返事が来るまで「調律中」と出し続けるため、知らせないと、そのまま止まって見える
 */
import type { TuneIn, TuneOut } from './tuner';

export interface TuneHandlers {
  /** ストップ 1 つぶんの調律が届いた */
  result(m: TuneOut): void;
  /** Worker を作れない、ファイルを読み込めない、または調律で例外が出た（以後の返事は来ない） */
  fail(): void;
}

/** spawn() の Worker に依頼を送る。作れなければ失敗を知らせて null を返す */
export function runTuner(spawn: () => Worker, msg: TuneIn, on: TuneHandlers): Worker | null {
  let w: Worker;
  try {
    w = spawn();
  } catch {
    on.fail();
    return null;
  }
  w.onmessage = (e: MessageEvent<TuneOut>) => on.result(e.data);
  w.onerror = (e) => {
    /* コンソールへ未処理の例外として出さない（失敗は画面で知らせる） */
    e.preventDefault();
    w.terminate();
    on.fail();
  };
  w.postMessage(msg);
  return w;
}
