/** 検査の道具（behavior・style・audio-golden など）の引数と、始める前の確かめ */
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { BASE } from '../../src/data/redirects';

/** 使い方の誤りとして、終了コード 2 で止める */
export function failUsage(help: string, msg?: string): never {
  if (msg) console.error(msg);
  console.error(help);
  process.exit(2);
}

/** args から「k 値」を取り出す。値がなければ usage を呼ぶ */
export function takeOpt(args: string[], k: string, usage: (msg: string) => never): string | undefined {
  const i = args.indexOf(k);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined) usage(`${k} の値がありません`);
  args.splice(i, 2);
  return v;
}

/** args から値のないオプション k を取り出す */
export function takeFlag(args: string[], k: string): boolean {
  const i = args.indexOf(k);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
}

/** 記録の保存先は、まだないか空のフォルダだけ */
export function needEmptyDir(dir: string, usage: (msg: string) => never): void {
  if (existsSync(dir) && (!statSync(dir).isDirectory() || readdirSync(dir).length > 0))
    usage(`保存先が空のフォルダではありません: ${dir}`);
}

/** base で開発サーバが応じなければ例外にする */
export async function needDevServer(base: string): Promise<void> {
  if (!(await fetch(`${base}${BASE}`).catch(() => null))?.ok)
    throw new Error(`${base}${BASE} が開けません。bun run dev で開発サーバを起動してください`);
}

/** dir が root の中か。まだ無いフォルダは、ある先祖までたどってリンクを解いてから比べる */
export function inside(root: string, dir: string): boolean {
  let real = dir;
  const rest: string[] = [];
  while (!existsSync(real) && dirname(real) !== real) {
    rest.unshift(basename(real));
    real = dirname(real);
  }
  const rel = relative(root, join(realpathSync(real), ...rest));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}
