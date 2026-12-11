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

/**
 * load() で曲のデータを読み、読めなければ spawn() の Worker に id の曲を読ませる。
 * 手持ちのファイルの曲（'file'）のデータは手元で作るので、Worker では読み直せない
 */
export function retryInWorker<D>(load: () => Promise<D>, spawn: () => Worker, id: string): Promise<D> {
  if (id === 'file') return load();
  return load().catch(
    () =>
      new Promise<D>((resolve, reject) => {
        const w = spawn();
        const end = (data?: D) => {
          w.terminate();
          if (data) resolve(data);
          else reject(new Error(`曲のデータ ${id} を読めません`));
        };
        w.onmessage = (e: MessageEvent<Reply<D>>) => end(e.data.data);
        w.onerror = () => end();
        w.postMessage(id);
      }),
  );
}

/** Worker の側: 届いた id の曲を load で読んで返す */
export function serveScore<D>(load: (id: string) => Promise<D>): void {
  self.onmessage = (e: MessageEvent<string>) => {
    load(e.data).then(
      (data) => self.postMessage({ data }),
      () => self.postMessage({}),
    );
  };
}
