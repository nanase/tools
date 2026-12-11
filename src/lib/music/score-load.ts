/**
 * 曲の音符のデータの読み込みに失敗したときの取り直し（楽器のページ）。
 * Safari（WebKit）は失敗した import() をページごとに覚え、呼び直してもファイルを取りに行かない。
 * 曲のファイルが読む共通ファイルの失敗も同じで、そのあとはどの曲も読めなくなる。
 * Worker は読み込みの記録をページと別に持つので、失敗したら曲を読むための Worker を作って読み直す。
 * Worker はビルドで 1 ファイル（そのページの全部の曲を含む）になるので、失敗したときだけ作り、使うたびに捨てる
 */

/** Worker の返事（読めなければ data がない） */
interface Reply<D> {
  data?: D;
}

/** spawn() の Worker に key の曲を読ませる */
function ask<D>(spawn: () => Worker, key: string): Promise<D> {
  return new Promise((resolve, reject) => {
    const w = spawn();
    const end = (data?: D) => {
      w.terminate();
      if (data) resolve(data);
      else reject(new Error(`曲のデータ ${key} を読めません`));
    };
    w.onmessage = (e: MessageEvent<Reply<D>>) => end(e.data.data);
    w.onerror = (e) => {
      e.preventDefault();
      end();
    };
    w.postMessage(key);
  });
}

/**
 * ページの曲の読み込みに取り直しを足す。返す関数は load() で読み、読めなければ spawn() の Worker に key の曲を読ませる。
 * key は曲の欄の値か scores/ の名前（Worker の側の読み込みに合わせる）。手持ちのファイルの曲（'file'）のデータは
 * 手元で作るので、Worker では読み直せない。
 * Worker で読んだ曲は覚え、読み込み中の同じ曲は 1 つの Worker を待つ（失敗は覚えない）
 */
export function scoreRetry<D>(spawn: () => Worker): (load: () => Promise<D>, key: string) => Promise<D> {
  const asked = new Map<string, Promise<D>>();
  const inWorker = (key: string) => {
    let p = asked.get(key);
    if (!p) {
      p = ask<D>(spawn, key);
      asked.set(key, p);
      p.catch(() => asked.delete(key));
    }
    return p;
  };
  return (load, key) => {
    if (key === 'file') return load();
    return asked.get(key) ?? load().catch(() => inWorker(key));
  };
}

/** Worker の側: 届いた key の曲を load で読んで返す */
export function serveScore<D>(load: (key: string) => Promise<D>): void {
  self.onmessage = (e: MessageEvent<string>) => {
    load(e.data).then(
      (data) => self.postMessage({ data } satisfies Reply<D>),
      () => self.postMessage({} satisfies Reply<D>),
    );
  };
}
