/**
 * 失敗した import() を Worker で取り直す（Safari 向け）。
 * Safari（WebKit）は失敗した import() をページごとに覚え、呼び直してもファイルを取りに行かない。
 * Worker は読み込みの記録をページと別に持つので、失敗したら Worker を作って読ませる。
 * Worker はビルドで依存を含む 1 ファイルになるので import() が残らず、取りに行くのは Worker のファイルだけになる。
 * 失敗したときだけ作り、使うたびに捨てる。返事は値が null でも読めたと分かる形にする
 * （曲のデータは key で覚えて束ねる別の形で lib/music/score-load.ts、カードの図柄は絵を頼み続けるので scripts/card-motion.ts）
 */

/** Worker の返事。読めなければ ok が偽 */
type Reply<O> = { ok: true; data: O } | { ok: false };

/** spawn() の Worker に msg を送り、返事を 1 つ受け取って Worker を捨てる。読めなければ拒否する */
export function askWorker<I, O>(spawn: () => Worker, msg: I): Promise<O> {
  return new Promise((resolve, reject) => {
    const w = spawn();
    const end = (r?: Reply<O>) => {
      w.terminate();
      if (r?.ok) resolve(r.data);
      else reject(new Error('Worker で読めません'));
    };
    w.onmessage = (e: MessageEvent<Reply<O>>) => end(e.data);
    w.onerror = (e) => {
      e.preventDefault();
      end();
    };
    w.postMessage(msg);
  });
}

/** Worker の側: 届いた依頼を load で処理して返す。load が拒否したら読めなかったと返す */
export function serveWorker<I, O>(load: (msg: I) => Promise<O>): void {
  self.onmessage = (e: MessageEvent<I>) => {
    load(e.data).then(
      (data) => self.postMessage({ ok: true, data } satisfies Reply<O>),
      () => self.postMessage({ ok: false } satisfies Reply<O>),
    );
  };
}
