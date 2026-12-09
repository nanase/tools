/**
 * データを作るスクリプトが、元のファイルをリポジトリの外に残して使い回すための処理
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** 置き場（引数の 1 つ目。省略すると OS の一時ディレクトリの nanase-tools-<name>）を作って返す */
export function cacheDir(name: string): string {
  const dir = process.argv[2] ?? join(tmpdir(), `nanase-tools-${name}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * 置き場へ書く。一時ファイルに書いてから名前を変えるので、書いている途中で止まっても path には欠けたファイルが残らない
 * （一時ファイルは残りうるが、path とは別の名前なので、次の実行は取り直す）
 */
export function writeAtomic(path: string, data: string | Uint8Array): void {
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, data);
    renameSync(tmp, path);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

/** url の本文を文字列で返す。応答が失敗のときは例外にする（エラーの応答を置き場に残さないため） */
export async function fetchText(url: string, init?: RequestInit): Promise<string> {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
}

/** path があれば読み、なければ make の結果を書いて返す */
export async function cached(path: string, make: () => Promise<string>): Promise<string> {
  if (existsSync(path)) return readFileSync(path, 'utf8');
  const s = await make();
  writeAtomic(path, s);
  return s;
}

export interface DownloadOpts {
  headers?: Record<string, string>;
  /** ダウンロードの前に出す行 */
  log?: string;
  /** 応答が失敗のときの例外の文。省くと「<url>: <status>」 */
  fail?: (status: number) => string;
}

/** path がなければ url をそのまま（バイト列で）保存する。path を返す */
export async function download(url: string, path: string, opts: DownloadOpts = {}): Promise<string> {
  if (existsSync(path)) return path;
  if (opts.log) console.log(opts.log);
  const r = await fetch(url, { headers: opts.headers });
  if (!r.ok) throw new Error(opts.fail?.(r.status) ?? `${url}: ${r.status}`);
  writeAtomic(path, new Uint8Array(await r.arrayBuffer()));
  return path;
}
