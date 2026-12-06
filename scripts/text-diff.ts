/**
 * 2 つの文章の差分を git diff --no-index で出す。scripts/dist-diff.ts と scripts/behavior.ts が使う
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** a と b の差分の本体部分（@@ から先）。tmp は書き込める一時フォルダ（a・b という名前のファイルを置く） */
export function gitDiff(tmp: string, a: string, b: string): string[] {
  /* 末尾の改行がないと git が「No newline at end of file」を足す */
  writeFileSync(join(tmp, 'a'), `${a}\n`);
  writeFileSync(join(tmp, 'b'), `${b}\n`);
  const r = spawnSync('git', ['diff', '--no-index', '--no-ext-diff', '--no-color', '-U1', 'a', 'b'], {
    cwd: tmp,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  if (r.error) return [`(git で差分を出せません: ${r.error.message})`];
  if (r.status !== 0 && r.status !== 1)
    return [`(git が失敗しました: 終了コード ${r.status} ${(r.stderr ?? '').trim()})`];
  const lines = (r.stdout ?? '').split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith('@@'));
  return at < 0 ? lines : lines.slice(at).filter((l) => l !== '');
}
