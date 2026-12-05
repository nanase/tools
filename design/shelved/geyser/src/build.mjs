// デザイン案を 1 枚の HTML にまとめる。node build.mjs <出力名>
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const rd = (...p) => readFileSync(join(here, ...p), 'utf8');
/* リポジトリの作業ツリー。既定はこのフォルダから 4 つ上 */
const REPO = process.env.TOOLS_REPO || join(here, '../../../..');
const site = readFileSync(`${REPO}/src/styles/site.css`, 'utf8');
const model = rd('model.js').replace(/^export /gm, '');
const out = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>間欠泉 デザイン案</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fira+Mono:wght@500;700&display=swap">
<style>${site}\n${rd('extra.css')}</style></head>
<body>${rd('body.html')}<script>const REC=${rd('rec.json')};\n${model}\n${rd('view.js')}\n${rd('app.js')}</script></body></html>`;
const file = join(here, '..', process.argv[2] || 'geyser-design-1.html');
writeFileSync(file, out);
console.log(file, out.length);
