/**
 * 雪の結晶のページの図に並べる小さな結晶の絵（public/snow-crystal/atlas.webp）を作る。ヘッドレスの Chrome を使う。
 *
 *   bun run data:snow-crystal-atlas
 *
 * ページと同じ計算（limb.ts）で、形の乱れなしの結晶を条件ごとに育て、ページと同じシェーダ（ice-gl.ts）で背景なしに描く。
 * 並びと大きさは src/tools/snow-crystal/atlas.ts。計算の係数や描き方を変えたら作り直す。GPU によって画素の値が少し変わる
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromeBin, launchHeadless } from './headless';
import { cdp, openSocket } from './lib/cdp';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = `${ROOT}public/snow-crystal/`;

/* ページの中で動かす分は、実行中の bun でまとめる */
const code = execFileSync(
  process.execPath,
  ['build', `${ROOT}scripts/snow-crystal-atlas-page.ts`, '--target=browser', '--minify'],
  { cwd: ROOT, encoding: 'utf8' },
);

const browser = launchHeadless(
  'snow-crystal-atlas',
  ['--use-angle=metal', '--ignore-gpu-blocklist'],
  chromeBin() ?? undefined,
);
await cdp(browser.port);
const { send } = await openSocket(browser.port);
const run = async (expression: string): Promise<unknown> => {
  const m = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails));
  return m.result?.result?.value;
};
await run(code);
const url = String(await run('window.drawAtlas()'));
browser.close();

const head = 'data:image/webp;base64,';
if (!url.startsWith(head)) throw new Error('WebP で書き出せません');
const file = Buffer.from(url.slice(head.length), 'base64');
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}atlas.webp`, file);
console.log(`atlas.webp ${(file.length / 1024).toFixed(1)} KB`);
process.exit(0);
