/** 見本の PNG を webp に圧縮する。cwebp が要る */
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';

const cwebp = (...a: string[]): void => {
  const r = spawnSync('cwebp', ['-quiet', '-m', '6', '-sharp_yuv', ...a], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`cwebp: ${r.error?.message ?? r.stderr}`);
};
/** <base>.webp と、画像を選ぶボタンに出す小さい <base>-s.webp を書く。max は大きいほうの上限のバイト数 */
export function writeWebp(png: string, base: string, max: number): void {
  const f = `${base}.webp`;
  cwebp('-q', '90', png, '-o', f);
  if (statSync(f).size > max) cwebp('-size', String(max), '-pass', '6', png, '-o', f);
  cwebp('-q', '86', '-resize', '138', '92', png, '-o', `${base}-s.webp`);
}
