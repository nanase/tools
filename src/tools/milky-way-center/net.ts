/** 配布しているファイルの読み込み */
export class NetworkError extends Error {}

/** 読めなかったときに、もう一度読むまでの時間 [ms] */
const RETRY = [1000, 4000];
/** 続けて読めなければ NetworkError を投げる */
export async function bytes(url: string, n = 0): Promise<ArrayBuffer> {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    return await r.arrayBuffer();
  } catch (e) {
    if (n >= RETRY.length) throw new NetworkError(`${url}: ${e}`);
    await new Promise((done) => setTimeout(done, RETRY[n]));
    return bytes(url, n + 1);
  }
}
