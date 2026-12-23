/**
 * JPEG と画像の最適化のページの見本の画像（public/still/<名前>.webp）を描く。ヘッドレスの Chrome を使う。
 *
 *   bun run data:still-images [--spp 回数] [--png 置き場] [名前 ...]
 *
 * 場面は scripts/still-images-scenes.ts の距離関数で、写真や生成した画像は使わない。
 * --png を付けると、WebP にせず PNG を置き場へ書く（下見用）。GPU によって画素の値が少し変わる
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromeBin, launchHeadless } from './headless';
import { cdp, openSocket } from './lib/cdp';

const ROOT = fileURLToPath(new URL('../', import.meta.url)),
  OUT = `${ROOT}public/still/`;
const args = process.argv.slice(2),
  opt = (k: string): string | undefined => {
    const i = args.indexOf(k);
    return i < 0 ? undefined : args.splice(i, 2)[1];
  };
const spp = Number(opt('--spp') ?? 2400),
  png = opt('--png'),
  names = args.length ? args : ['still', 'market'];

/* 描き終えてから止まらないよう、WebP にする道具を先に確かめる */
if (!png) execFileSync('cwebp', ['-version']);
const dir = png ?? mkdtempSync(join(tmpdir(), 'still-images-'));
mkdirSync(dir, { recursive: true });

const code = execFileSync(process.execPath, ['build', `${ROOT}scripts/still-images-page.ts`, '--target=browser'], {
  cwd: ROOT,
  encoding: 'utf8',
});
const browser = launchHeadless(
  'still-images',
  ['--use-angle=metal', '--ignore-gpu-blocklist'],
  chromeBin() ?? undefined,
);
await cdp(browser.port);
for (const name of names) {
  const { send, ws } = await openSocket(browser.port);
  const run = async (expression: string): Promise<unknown> => {
    const m = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 2000));
    return m.result?.result?.value;
  };
  await run(`(()=>{${code}})()`);
  const err = await run(`stills.start('${name}')`);
  if (err) throw new Error(String(err));
  const t0 = Date.now();
  for (let n = 0; n < spp; n += 8) await run(`stills.step(${Math.min(8, spp - n)})`);
  const buf = Buffer.from(String(await run('stills.image()')).split(',')[1], 'base64'),
    file = join(dir, `${name}.png`);
  writeFileSync(file, buf);
  if (!png) execFileSync('cwebp', ['-quiet', '-lossless', '-z', '9', file, '-o', `${OUT}${name}.webp`]);
  console.log(`${name}: ${spp} 回 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  ws.close();
}
browser.close();
if (!png) rmSync(dir, { recursive: true });
process.exit(0);
