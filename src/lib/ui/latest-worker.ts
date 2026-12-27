/**
 * Web Worker に計算を頼み、計算中に来た依頼は最新の 1 つ（実際は「あった」というフラグだけ）を後で流す。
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
  /** Worker からの応答 */
  onReply: (reply: Reply) => void;
  /** Worker を作った直後に呼ぶ。最初の依頼の前に、Worker へ渡しておく状態（画像など）を送る */
  onSpawn?: () => void;
  /**
   * Worker がエラーになり、メインスレッドへ切り替えた後に呼ぶ。計算中でなくなっていて、待たせた依頼のフラグも消えている。
   * 落ちた Worker の計算と待たせた依頼は、ここで最新の状態から 1 回頼み直して引き受ける
   */
  onFail: () => void;
  /**
   * 依頼の途中で例外が起き、計算中と待たせた依頼のフラグを外した後に呼ぶ（例外はこの後、そのまま伝わる）。
   * 計算中の表示など、計算が終わるときに戻すつもりだったものを、ここで戻す
   */
  onError?: () => void;
}

export interface LatestWorker {
  /** Worker が動いている */
  readonly alive: boolean;
  /**
   * 計算を頼む。計算中なら begin も local も呼ばず、あとで settle() が true を返すようにする。
   * 空いていれば計算中にして begin() で依頼を作る（表示や番号づけなど、頼む直前の処理もここに書く）。
   * Worker が無ければ作り（作れたら onSpawn を呼ぶ）、依頼を Worker へ送る。
   * Worker を使えないときは local(依頼) を 16 ms 待ってから呼ぶ。
   * 計算が終わったら、呼び出し側が settle() か release() を呼ぶ。応答が何度かに分かれて 1 回の計算になるときは、
   * 最後の応答で呼ぶ。local の中で呼んでもよい。
   * begin・onSpawn・Worker への送信・local が例外を投げたら、計算中と待たせた依頼のフラグを外し、onError を呼んで、
   * 例外をそのまま伝える。待たせた依頼は捨てるので、最新の状態の計算は次の依頼から始まる
   */
  request<J>(begin: () => J, local: (job: J) => void): void;
  /** 計算が終わった。計算中でなくし、待たせた依頼があれば true を返してフラグを消す */
  settle(): boolean;
  /** 計算中でなくする。待たせた依頼のフラグは残す */
  release(): void;
  /** Worker があれば、そこへメッセージを送る。無ければ何もしない */
  send(message: unknown, transfer?: Transferable[]): void;
}

export function latestWorker<Reply>(o: LatestWorkerOptions<Reply>): LatestWorker {
  let worker: Worker | null = null;
  let noWorker = false;
  let busy = false;
  let pending = false;
  /** 依頼ごとに進める番号。local の例外で、後から始まった計算の計算中を解かないために使う */
  let seq = 0;

  /** 計算を諦める。計算中と待たせた依頼のフラグを外し、ページへ知らせる */
  function abort(): void {
    busy = false;
    pending = false;
    o.onError?.();
  }

  /** 使うのをやめる Worker から、受け取りと後始末を外して止める */
  function discard(w: Worker): void {
    w.onmessage = null;
    w.onerror = null;
    w.terminate();
  }

  function make(): Worker | null {
    try {
      const w = o.spawn();
      /* 切り替えた後は、エラーになった Worker からの遅れた応答を、切り替えた後の計算の応答と取り違えない */
      w.onmessage = (e: MessageEvent<Reply>) => {
        if (worker === w) o.onReply(e.data);
      };
      w.onerror = (e) => {
        e.preventDefault();
        if (worker !== w) return;
        discard(w);
        worker = null;
        noWorker = true;
        busy = false;
        pending = false;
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
      const mine = ++seq;
      try {
        const j = begin();
        if (!worker && !noWorker) {
          worker = make();
          if (worker) {
            try {
              o.onSpawn?.();
            } catch (err) {
              /* 状態を渡せなかった Worker は使わない。次の依頼で作り直す */
              discard(worker);
              worker = null;
              throw err;
            }
          }
        }
        if (worker) worker.postMessage(j);
        else
          setTimeout(() => {
            try {
              local(j);
            } catch (err) {
              if (seq === mine) abort();
              throw err;
            }
          }, LOCAL_DELAY_MS);
      } catch (err) {
        abort();
        throw err;
      }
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
