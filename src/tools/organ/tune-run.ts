/**
 * 調律の Worker を起こし、返事と失敗を渡す（client.ts の retune から使う）。
 * Worker のファイル自体を読み込めなかったとき（通信の失敗など）は onerror が 1 回届くので、そこで失敗を知らせる。
 * 返事が来るまで「調律中」と出し続けるため、失敗を知らせないと、そのまま止まって見える
 */
import type { TuneIn, TuneOut } from './tuner';

export interface TuneHandlers {
  /** ストップ 1 つぶんの調律が届いた */
  result(m: TuneOut): void;
  /** Worker を作れない、またはファイルを読み込めなかった（返事は来ない） */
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
