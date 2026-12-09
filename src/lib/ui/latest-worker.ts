/**
 * Web Worker に計算を頼み、計算中に来た依頼は最新の 1 つ（実際は「あった」という印だけ）を後で流す。
 * Worker を作れないとき、作った後にエラーになったときは、メインスレッドで同じ計算をする。
 * 依頼の番号づけと、計算中の表示は呼び出し側が持つ
 */

/** メインスレッドで計算するときの待ち（描画を 1 フレーム挟むため） */
const LOCAL_DELAY_MS = 16;

export interface LatestWorkerOptions<Reply> {
  /**
   * Worker を作る。`new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })` は
   * ビルドが探せるように、ページのファイルへ書く。作れなければ例外を投げてよい
   */
  spawn: () => Worker;
  /** Worker からの返事 */
  onReply: (reply: Reply) => void;
  /** Worker を作った直後に呼ぶ。最初の依頼の前に、Worker へ渡しておく状態（画像など）を送る */
  onSpawn?: () => void;
  /** Worker がエラーになり、メインスレッドへ切り替えた後に呼ぶ。計算中でなくなっている。新しく計算を頼み直すのはここ */
  onFail: () => void;
}

export interface LatestWorker {
  /** Worker が動いている */
  readonly alive: boolean;
  /**
   * 計算を頼む。計算中なら begin も local も呼ばず、あとで settle() が true を返すようにする。
   * 空いていれば計算中にして begin() で依頼を作る（表示や番号づけなど、頼む直前の処理もここに書く）。
   * Worker が無ければ作り（作れたら onSpawn を呼ぶ）、依頼を Worker へ送る。
   * Worker を使えないときは local(依頼) を 16 ms 待ってから呼ぶ。
   * 計算が終わったら、呼び出し側が settle() か release() を呼ぶ。返事が何度かに分かれて 1 回の計算になるときは、
   * 最後の返事で呼ぶ。local の中で呼んでもよい。
   * begin や local が例外を投げると、計算中のまま止まる
   */
  request<J>(begin: () => J, local: (job: J) => void): void;
  /** 計算が終わった。計算中でなくし、待たせた依頼があれば true を返して印を消す */
  settle(): boolean;
  /** 計算中でなくする。待たせた依頼の印は残す */
  release(): void;
  /** Worker があれば、そこへメッセージを送る。無ければ何もしない */
  send(message: unknown, transfer?: Transferable[]): void;
}

export function latestWorker<Reply>(o: LatestWorkerOptions<Reply>): LatestWorker {
  let worker: Worker | null = null;
  let noWorker = false;
  let busy = false;
  let pending = false;

  function make(): Worker | null {
    try {
      const w = o.spawn();
      w.onmessage = (e: MessageEvent<Reply>) => o.onReply(e.data);
      w.onerror = (e) => {
        e.preventDefault();
        worker = null;
        noWorker = true;
        busy = false;
        o.onFail();
      };
      return w;
    } catch {
      noWorker = true;
      return null;
    }
  }

  return {
    get alive() {
      return worker !== null;
    },
    request(begin, local) {
      if (busy) {
        pending = true;
        return;
      }
      busy = true;
      const j = begin();
      if (!worker && !noWorker) {
        worker = make();
        if (worker) o.onSpawn?.();
      }
      if (worker) worker.postMessage(j);
      else setTimeout(() => local(j), LOCAL_DELAY_MS);
    },
    settle() {
      busy = false;
      const p = pending;
      pending = false;
      return p;
    },
    release() {
      busy = false;
    },
    send(message, transfer) {
      worker?.postMessage(message, transfer ?? []);
    },
  };
}
