/**
 * ページごとの共有の画像（public/og/<id>.png）を、カードの図柄から作る。中身は scripts/lib/og-page.ts にある。
 *
 *   bun run data:og-pages            古い画像と、まだない画像だけを作る
 *   bun run data:og-pages --all      全部を作り直す
 *
 * 図柄・ページ名・説明・見た目のどれかが変わると画像は古くなり、test/scripts/og-pages.test.ts が落ちる。
 * 選んだ色と作ったときのハッシュを scripts/og-pages.json に控える。ツールの一覧にない画像は消す。
 * 書体（LINE Seed JP、SIL OFL 1.1）は Google Fonts から読む。撮った PNG は 256 色に減らし、3 分の 1 ほどの大きさにする
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { TOOLS, type Tool } from '../src/data/tools';
import { launchHeadless } from './headless';
import { openSocket, type Socket } from './lib/cdp';
import { FIT, H, type Hue, hueHtml, hueOf, type OgRecord, ogHash, ogHtml, pickHues, W } from './lib/og-page';
import { decodePng } from './lib/png';
import { sleep } from './lib/sleep';

/** 並べて撮るタブの数 */
const TABS = 4;

const OUT = fileURLToPath(new URL('../public/og/', import.meta.url)),
  RECORD = new URL('og-pages.json', import.meta.url),
  site = readFileSync(new URL('../src/styles/site.css', import.meta.url), 'utf8');
const old: OgRecord = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : {};
const fresh = (t: Tool): boolean => {
  const r = old[t.id];
  return !!r && existsSync(join(OUT, `${t.id}.png`)) && ogHash(ogHtml(t, r.hues, site)) === r.hash;
};
const todo = process.argv.includes('--all') ? [...TOOLS] : TOOLS.filter((t) => !fresh(t));

/** HTML を開き、読み込みが終わるのを待つ */
async function open(s: Socket, file: string, html: string): Promise<void> {
  writeFileSync(file, html);
  const url = pathToFileURL(file).href;
  await s.send('Page.navigate', { url });
  for (let i = 0; i < 300; i++) {
    if ((await evaluate(s, `location.href === ${JSON.stringify(url)} && document.readyState`)) === 'complete') return;
    await sleep(100);
  }
  throw new Error('30 秒待っても読み込みが終わりません');
}
async function evaluate(s: Socket, expression: string): Promise<unknown> {
  const r = await s.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
}
async function shoot(s: Socket, width: number, height: number): Promise<Buffer> {
  const r = (await s.send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width, height, scale: 1 },
  })) as { result?: { data?: string } };
  if (!r.result?.data) throw new Error('撮れませんでした');
  return Buffer.from(r.result.data, 'base64');
}

const made: OgRecord = {};
async function make(s: Socket, dir: string, t: Tool): Promise<void> {
  /* 別のページと同じ URL を続けて開くと、読み込みの終わりを取り違える */
  await open(s, join(dir, `${t.id}-hue.html`), hueHtml(t, site));
  const { data } = decodePng(await shoot(s, 720, 96)),
    count = new Map<Hue, number>();
  for (let i = 0; i < data.length; i += 4) {
    const k = hueOf(data[i], data[i + 1], data[i + 2]);
    if (k) count.set(k, (count.get(k) ?? 0) + 1);
  }
  const hues = pickHues(count),
    html = ogHtml(t, hues, site);
  await open(s, join(dir, `${t.id}.html`), html);
  const bad = await evaluate(s, FIT);
  if (bad !== '') throw new Error(`${t.id}: ${bad}`);
  await sharp(await shoot(s, W, H))
    .png({ palette: true, colours: 256, dither: 1, effort: 10 })
    .toFile(join(OUT, `${t.id}.png`));
  made[t.id] = { hues, hash: ogHash(html) };
}

mkdirSync(OUT, { recursive: true });
if (todo.length) {
  const dir = mkdtempSync(join(tmpdir(), 'nanase-tools-og-pages-')),
    browser = launchHeadless('og-pages', ['--hide-scrollbars', `--window-size=${W},${H}`]),
    queue = [...todo];
  try {
    await Promise.all(
      Array.from({ length: Math.min(TABS, todo.length) }, async () => {
        /* 最初の 1 つがつながるまで、ブラウザの起動を待つ */
        let s: Socket | undefined;
        for (let i = 0; !s; i++) {
          s = await openSocket(browser.port).catch((e) => {
            if (i > 50) throw e;
            return undefined;
          });
          if (!s) await sleep(200);
        }
        await s.send('Page.enable');
        await s.send('Emulation.setDeviceMetricsOverride', {
          width: W,
          height: H,
          deviceScaleFactor: 1,
          mobile: false,
        });
        for (let t = queue.shift(); t; t = queue.shift()) await make(s, dir, t);
        s.ws.close();
      }),
    );
  } finally {
    browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const ids = new Set(TOOLS.map((t) => t.id as string));
for (const f of readdirSync(OUT)) if (!ids.has(f.replace(/\.png$/, ''))) rmSync(join(OUT, f));
const record = Object.fromEntries(TOOLS.map((t) => [t.id, made[t.id] ?? old[t.id]]));
writeFileSync(
  RECORD,
  `{\n${Object.entries(record)
    .map(([id, r]) => `  ${JSON.stringify(id)}: { "hues": ["${r.hues.join('", "')}"], "hash": "${r.hash}" }`)
    .join(',\n')}\n}\n`,
);
console.log(`${todo.length} 枚を作り、${TOOLS.length - todo.length} 枚はそのまま使います`);
