/**
 * ページが public のデータを取りに行く処理。同じ URL は読み方（JSON かバイト列か）ごとに 1 回だけ取り、結果を使い回す。
 * 応答が失敗（r.ok でない）なら例外にする。失敗は覚えず、次に呼んだときに取り直す。
 * 使い回すので、返した値は書き換えない
 */
function once<T>(cache: Map<string, Promise<T>>, url: string, read: (r: Response) => Promise<T>): Promise<T> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return read(r);
    });
    cache.set(url, p);
    p.catch(() => cache.delete(url));
  }
  return p;
}

const jsons = new Map<string, Promise<unknown>>();
const bytes = new Map<string, Promise<Uint8Array>>();

export const fetchJson = <T>(url: string): Promise<T> =>
  once(jsons, url, (r) => r.json() as Promise<unknown>) as Promise<T>;

export const fetchBytes = (url: string): Promise<Uint8Array> =>
  once(bytes, url, async (r) => new Uint8Array(await r.arrayBuffer()));
