/** layout の Chrome の起動と、窓ごとのページの割り当て */

/** 起動に失敗したら、起動できた Chrome をすべて止めてサーバも閉じる */
export async function launchLayoutBrowsers<B extends { stop(): Promise<void> }>(
  count: number,
  launch: () => Promise<B>,
  closeServer: () => void,
): Promise<B[]> {
  const results = await Promise.allSettled(Array.from({ length: count }, () => Promise.resolve().then(launch)));
  const browsers = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const failure = results.find((r) => r.status === 'rejected');
  if (failure?.status === 'rejected') {
    await Promise.allSettled(browsers.map((b) => Promise.resolve().then(() => b.stop())));
    closeServer();
    throw failure.reason;
  }
  return browsers;
}

export interface LayoutQueueResult {
  /** Chrome が切れたときに調べていたページ */
  interrupted: { page: string; window: number }[];
  /** 最後まで開けなかったページ */
  unopened: string[];
  /** 接続が切れた窓。最後のページを調べた直後の切断も含む */
  disconnected: number[];
}

/** 切れた窓だけ止め、ほかの窓は残りのページを調べる */
export async function runLayoutQueue<B extends { readonly closed: boolean }>(
  queue: string[],
  browsers: readonly (B | null)[],
  record: (page: string, window: number) => Promise<void>,
): Promise<LayoutQueueResult> {
  const interrupted: LayoutQueueResult['interrupted'] = [];
  const results = await Promise.allSettled(
    browsers.map(async (browser, window) => {
      while (!browser?.closed) {
        const page = queue.shift();
        if (!page) break;
        await record(page, window);
        if (browser?.closed) {
          interrupted.push({ page, window });
          break;
        }
      }
    }),
  );
  const failure = results.find((r) => r.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
  return {
    interrupted,
    unopened: [...queue],
    disconnected: browsers.flatMap((b, window) => (b?.closed ? [window] : [])),
  };
}

/** 接続が切れた窓と、調べられなかったページを失敗として報告する */
export function layoutQueueFailures(result: LayoutQueueResult): string[] {
  return [
    ...result.interrupted.map(
      ({ page, window }) => `${page}: 窓 ${window + 1} の Chrome が切れたため、検査を完了できませんでした`,
    ),
    ...result.disconnected.map((window) => `窓 ${window + 1} の Chrome との接続が切れました`),
    ...result.unopened.map((page) => `${page}: 開いていません`),
  ];
}
