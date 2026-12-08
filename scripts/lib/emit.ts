/** src/ の .ts を書き出すスクリプトの共通の処理 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** 長い文字列を、行の長さが 120 字を超えないように分けて連結する式にする。区切りは空白 */
export function splitLiteral(s: string, indent: string): string {
  const parts: string[] = [];
  for (let i = 0; i < s.length; ) {
    let j = Math.min(s.length, i + 110);
    if (j < s.length) j = s.lastIndexOf(' ', j) + 1 || j;
    parts.push(s.slice(i, j));
    i = j;
  }
  return parts.map((p) => `${indent}'${p}'`).join(' +\n');
}

/** 書いたファイルをリポジトリの書式にそろえる */
export function biomeFormat(files: URL[]): void {
  spawnSync(process.execPath, ['x', 'biome', 'format', '--write', ...files.map((f) => fileURLToPath(f))], {
    stdio: 'inherit',
  });
}
